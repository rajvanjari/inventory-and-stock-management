CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL,
 verified_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE IF NOT EXISTS organizations (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
 currency TEXT NOT NULL DEFAULT 'INR', demo INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0,1))
) STRICT;
CREATE TABLE IF NOT EXISTS memberships (
 org_id TEXT NOT NULL REFERENCES organizations, user_id TEXT NOT NULL REFERENCES users,
 role TEXT NOT NULL CHECK (role IN ('owner','admin','inventory','warehouse','purchase','sales','accountant','viewer')),
 active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
 PRIMARY KEY (org_id,user_id)
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users, expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS session_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS login_limits (
 address_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, resets_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS warehouses (
 org_id TEXT NOT NULL REFERENCES organizations, id TEXT NOT NULL, name TEXT NOT NULL,
 code TEXT NOT NULL, PRIMARY KEY (org_id,id), UNIQUE (org_id,code)
) STRICT;
CREATE TABLE IF NOT EXISTS warehouse_access (
 org_id TEXT NOT NULL, user_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
 PRIMARY KEY (org_id,user_id,warehouse_id),
 FOREIGN KEY (org_id,user_id) REFERENCES memberships,
 FOREIGN KEY (org_id,warehouse_id) REFERENCES warehouses
) STRICT;
CREATE TABLE IF NOT EXISTS classifications (
 org_id TEXT NOT NULL REFERENCES organizations, id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK (kind IN ('category','brand')), name TEXT NOT NULL COLLATE NOCASE,
 parent_id TEXT, PRIMARY KEY (org_id,id), UNIQUE (org_id,kind,name),
 FOREIGN KEY (org_id,parent_id) REFERENCES classifications
) STRICT;
CREATE TABLE IF NOT EXISTS products (
 org_id TEXT NOT NULL REFERENCES organizations, id TEXT NOT NULL,
 sku TEXT NOT NULL COLLATE NOCASE, name TEXT NOT NULL COLLATE NOCASE, description TEXT NOT NULL DEFAULT '',
 oem TEXT NOT NULL DEFAULT '' COLLATE NOCASE, manufacturer_part TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
 barcode TEXT NOT NULL DEFAULT '' COLLATE NOCASE, category_id TEXT, brand_id TEXT,
 cost_paise INTEGER NOT NULL DEFAULT 0 CHECK (cost_paise >= 0),
 price_paise INTEGER NOT NULL DEFAULT 0 CHECK (price_paise >= 0),
 mrp_paise INTEGER NOT NULL DEFAULT 0 CHECK (mrp_paise >= 0),
 hsn TEXT NOT NULL DEFAULT '', gst_bps INTEGER NOT NULL DEFAULT 0 CHECK (gst_bps BETWEEN 0 AND 10000),
 unit TEXT NOT NULL DEFAULT 'piece', min_stock INTEGER NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
 reorder_qty INTEGER NOT NULL DEFAULT 0 CHECK (reorder_qty >= 0),
 condition TEXT NOT NULL DEFAULT 'New', warranty TEXT NOT NULL DEFAULT '',
 compatibility TEXT NOT NULL DEFAULT 'unknown' CHECK (compatibility IN ('confirmed','universal','unknown')),
 archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (org_id,id), UNIQUE (org_id,sku),
 FOREIGN KEY (org_id,category_id) REFERENCES classifications,
 FOREIGN KEY (org_id,brand_id) REFERENCES classifications
) STRICT;
CREATE INDEX IF NOT EXISTS product_name ON products(org_id,archived,name,id);
CREATE INDEX IF NOT EXISTS product_oem ON products(org_id,oem);
CREATE INDEX IF NOT EXISTS product_mpn ON products(org_id,manufacturer_part);
CREATE INDEX IF NOT EXISTS product_barcode ON products(org_id,barcode);
CREATE TABLE IF NOT EXISTS fitments (
 org_id TEXT NOT NULL, id TEXT NOT NULL, product_id TEXT NOT NULL,
 category TEXT NOT NULL, manufacturer TEXT NOT NULL COLLATE NOCASE, model TEXT NOT NULL COLLATE NOCASE,
 variant TEXT NOT NULL DEFAULT '', fuel TEXT NOT NULL DEFAULT '', engine TEXT NOT NULL DEFAULT '',
 year_from INTEGER NOT NULL CHECK (year_from BETWEEN 1900 AND 2200),
 year_to INTEGER NOT NULL CHECK (year_to BETWEEN year_from AND 2200),
 source TEXT NOT NULL, PRIMARY KEY (org_id,id),
 FOREIGN KEY (org_id,product_id) REFERENCES products
) STRICT;
CREATE INDEX IF NOT EXISTS fitment_vehicle ON fitments(org_id,category,manufacturer,model,year_from,year_to);
CREATE TABLE IF NOT EXISTS balances (
 org_id TEXT NOT NULL, warehouse_id TEXT NOT NULL, product_id TEXT NOT NULL,
 on_hand INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
 reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND on_hand),
 carrying_paise INTEGER NOT NULL DEFAULT 0 CHECK (carrying_paise >= 0 AND (on_hand > 0 OR carrying_paise = 0)),
 PRIMARY KEY (org_id,warehouse_id,product_id),
 FOREIGN KEY (org_id,warehouse_id) REFERENCES warehouses,
 FOREIGN KEY (org_id,product_id) REFERENCES products
) STRICT;
CREATE INDEX IF NOT EXISTS balance_product ON balances(org_id,product_id,warehouse_id);
CREATE TABLE IF NOT EXISTS stock_transactions (
 org_id TEXT NOT NULL, id TEXT NOT NULL, warehouse_id TEXT NOT NULL, actor_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK (kind IN ('receipt','dispatch')), reference TEXT NOT NULL,
 purpose TEXT NOT NULL, remarks TEXT NOT NULL, idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (org_id,id), UNIQUE (org_id,idempotency_key),
 FOREIGN KEY (org_id,warehouse_id) REFERENCES warehouses,
 FOREIGN KEY (org_id,actor_id) REFERENCES memberships(org_id,user_id)
) STRICT;
CREATE INDEX IF NOT EXISTS tx_warehouse ON stock_transactions(org_id,warehouse_id,created_at DESC);
CREATE TABLE IF NOT EXISTS movements (
 org_id TEXT NOT NULL, transaction_id TEXT NOT NULL, product_id TEXT NOT NULL,
 delta INTEGER NOT NULL CHECK (delta <> 0), before_qty INTEGER NOT NULL CHECK (before_qty >= 0),
 after_qty INTEGER NOT NULL CHECK (after_qty >= 0 AND after_qty = before_qty + delta),
 cost_paise INTEGER NOT NULL CHECK (cost_paise >= 0),
 PRIMARY KEY (org_id,transaction_id,product_id),
 FOREIGN KEY (org_id,transaction_id) REFERENCES stock_transactions,
 FOREIGN KEY (org_id,product_id) REFERENCES products
) STRICT;
CREATE INDEX IF NOT EXISTS movement_product ON movements(org_id,product_id,transaction_id);
CREATE TABLE IF NOT EXISTS stock_alerts (
 org_id TEXT NOT NULL, warehouse_id TEXT NOT NULL, product_id TEXT NOT NULL,
 level TEXT NOT NULL CHECK (level IN ('low','out')), opened_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (org_id,warehouse_id,product_id),
 FOREIGN KEY (org_id,warehouse_id,product_id) REFERENCES balances
) STRICT;
CREATE TABLE IF NOT EXISTS audit_log (
 org_id TEXT NOT NULL, id TEXT NOT NULL, actor_id TEXT NOT NULL, event TEXT NOT NULL, entity_id TEXT NOT NULL,
 warehouse_id TEXT, before_json TEXT, after_json TEXT, at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (org_id,id), FOREIGN KEY (org_id,actor_id) REFERENCES memberships(org_id,user_id),
 FOREIGN KEY (org_id,warehouse_id) REFERENCES warehouses
) STRICT;
CREATE INDEX IF NOT EXISTS audit_time ON audit_log(org_id,at DESC);
CREATE TABLE IF NOT EXISTS import_jobs (
 org_id TEXT NOT NULL, id TEXT NOT NULL, actor_id TEXT NOT NULL,
 strategy TEXT NOT NULL CHECK (strategy IN ('create','skip','update')), warehouse_id TEXT,
 state TEXT NOT NULL CHECK (state IN ('preview','queued','complete')),
 input_json TEXT NOT NULL, result_json TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (org_id,id), FOREIGN KEY (org_id,actor_id) REFERENCES memberships(org_id,user_id),
 FOREIGN KEY (org_id,warehouse_id) REFERENCES warehouses
) STRICT;
CREATE INDEX IF NOT EXISTS jobs_state ON import_jobs(state,created_at);
CREATE TRIGGER IF NOT EXISTS no_movement_update BEFORE UPDATE ON movements BEGIN SELECT RAISE(ABORT,'Movement history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS no_movement_delete BEFORE DELETE ON movements BEGIN SELECT RAISE(ABORT,'Movement history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS no_transaction_update BEFORE UPDATE ON stock_transactions BEGIN SELECT RAISE(ABORT,'Stock transactions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS no_transaction_delete BEFORE DELETE ON stock_transactions BEGIN SELECT RAISE(ABORT,'Stock transactions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS no_audit_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT,'Audit history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS no_audit_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT,'Audit history is immutable'); END;
CREATE TABLE IF NOT EXISTS account_tokens (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users,
 purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset')), expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS token_user ON account_tokens(user_id,purpose);
CREATE TABLE IF NOT EXISTS product_images (
 org_id TEXT NOT NULL, product_id TEXT NOT NULL, image BLOB NOT NULL CHECK(length(image) BETWEEN 1 AND 1500000),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (org_id,product_id), FOREIGN KEY (org_id,product_id) REFERENCES products
) STRICT;
CREATE TABLE IF NOT EXISTS disabled_vehicle_categories (
 org_id TEXT NOT NULL REFERENCES organizations, category TEXT NOT NULL,
 PRIMARY KEY (org_id,category)
) STRICT;

-- Additive indexes for existing and fresh databases.
CREATE INDEX IF NOT EXISTS fitment_product ON fitments(org_id,product_id);
CREATE INDEX IF NOT EXISTS product_category_lookup ON products(org_id,archived,category_id,name,id);
CREATE INDEX IF NOT EXISTS product_brand_lookup ON products(org_id,archived,brand_id,name,id);
