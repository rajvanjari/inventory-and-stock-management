import { cookies } from "next/headers";
import sharp from "sharp";
import { audit, DomainError, membership, requirePermission } from "@/server/access";
import { sessionCookie, sessionUser } from "@/server/auth";
import { productDetails } from "@/server/catalogue";
import { store } from "@/server/db";

const maxBytes = 5_000_000;
type Context = { params: Promise<{ org: string; product: string }> };

async function authorize({ params }: Context) {
  const db = store();
  const user = sessionUser(db, (await cookies()).get(sessionCookie)?.value);
  if (!user) throw new DomainError("Sign in to open this image.", 401);
  const { org, product } = await params;
  const actor = membership(db, user.id, org);
  return { db, actor, product, org };
}

function failure(error: unknown) {
  if (error instanceof DomainError) return Response.json({ error: error.message }, { status: error.status });
  return Response.json({ error: "The product image could not be processed." }, { status: 500 });
}

export async function GET(_request: Request, context: Context) {
  try {
    const { db, actor, product, org } = await authorize(context);
    if (!productDetails(db, actor, product)) throw new DomainError("Product not found.", 404);
    const image = db.one<{ image: Uint8Array }>("SELECT image FROM product_images WHERE org_id=? AND product_id=?", org, product);
    if (!image) throw new DomainError("This product has no image.", 404);
    return new Response(new Uint8Array(image.image), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "Cross-Origin-Resource-Policy": "same-origin" },
    });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    if (request.headers.get("origin") !== (process.env.PARTFLEET_ORIGIN ?? "http://127.0.0.1:3000")) {
      throw new DomainError("Open the workspace before uploading an image.", 403);
    }
    const { db, actor, product, org } = await authorize(context);
    requirePermission(actor, "catalogue");
    const input = db.one<{ archived: number }>("SELECT archived FROM products WHERE org_id=? AND id=?", org, product);
    if (!input || input.archived) throw new DomainError("This product is unavailable.", 404);
    const payload = request.body?.getReader();
    if (!payload) throw new DomainError("Choose an image.");
    const parts: Uint8Array[] = [];
    let bytes = 0;
    for (let part = await payload.read(); !part.done; part = await payload.read()) {
      bytes += part.value.byteLength;
      if (bytes > maxBytes) {
        await payload.cancel();
        throw new DomainError("Choose an image smaller than 5 MB.", 413);
      }
      parts.push(part.value);
    }

    const original = Buffer.concat(parts);
    const hasSupportedSignature =
      (original[0] === 0xff && original[1] === 0xd8 && original[2] === 0xff) ||
      original.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      (original.toString("ascii", 0, 4) === "RIFF" && original.toString("ascii", 8, 12) === "WEBP");
    if (!hasSupportedSignature) throw new DomainError("Choose a JPEG, PNG or WebP image.");

    let image: Buffer;
    try {
      const pipeline = sharp(original, { limitInputPixels: 20_000_000, failOn: "warning" });
      const metadata = await pipeline.metadata();
      if (metadata.pages && metadata.pages > 1) throw new Error("Animated file");
      image = await pipeline.rotate().resize(640, 640, { fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    } catch { throw new DomainError("Choose a readable JPEG, PNG or WebP image within 20 megapixels."); }

    db.transaction(() => {
      const current = membership(db, actor.userId, org);
      requirePermission(current, "catalogue");
      if (!db.one("SELECT id FROM products WHERE org_id=? AND id=? AND archived=0", org, product)) {
        throw new DomainError("This product is unavailable.", 404);
      }
      db.run(`INSERT INTO product_images(org_id,product_id,image) VALUES(?,?,?)
        ON CONFLICT(org_id,product_id) DO UPDATE SET image=excluded.image,updated_at=CURRENT_TIMESTAMP`, org, product, image);
      audit(db, current, "product.image.updated", product);
    });
    return Response.json({ message: "Product image saved." });
  } catch (error) { return failure(error); }
}
