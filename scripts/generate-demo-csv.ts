import { writeFileSync } from "node:fs";
import { template, writeCsv } from "../src/server/csv.ts";

const groups = [
  ["Two-wheelers", "Braking", "Disc brake pad set|Brake shoe set|Rear brake cable|Master cylinder seal kit|Brake lever assembly"],
  ["Two-wheelers", "Electrical", "Spark plug|Ignition coil|Starter relay|Headlamp bulb|Regulator rectifier"],
  ["Three-wheelers", "Drivetrain", "Clutch plate kit|Drive belt|Gear selector cable|Wheel hub bearing|Drive shaft boot"],
  ["Passenger cars", "Filters", "Oil filter|Cabin air filter|Engine air filter|Fuel filter|Transmission filter"],
  ["Passenger cars", "Suspension", "Stabiliser link|Lower ball joint|Strut mount|Control arm bushing|Tie rod end"],
  ["SUVs", "Cooling", "Thermostat housing|Radiator cap|Water pump assembly|Coolant hose|Expansion tank cap"],
  ["Commercial vehicles", "Braking", "Air brake chamber|Brake adjuster|Brake drum|Brake lining set|Air dryer cartridge"],
  ["Vans", "Electrical", "Reverse lamp switch|Battery isolator|Alternator pulley|Wiper motor|Starter solenoid"],
  ["Tractors", "Hydraulics", "Hydraulic return filter|Lift arm pin|Hydraulic hose|Cylinder seal kit|Quick coupling"],
  ["Electric vehicles", "Service parts", "Cabin filter|Coolant pump|Wheel speed sensor|Reduction gear seal|Auxiliary battery clamp"],
] as const;
const brands = ["Horizon Components", "Fieldline Parts", "Meridian Auto Systems", "Sundial Motion", "Northfork Automotive"];
const headers = template.trim().split(",");
const rows = groups.flatMap(([vehicle, category, names], group) => names.split("|").flatMap((name, part) =>
  Array.from({ length: 15 }, (_, variant) => {
    const index = group * 75 + part * 15 + variant + 1;
    const code = String(index).padStart(4, "0");
    const record: Record<string, string | number> = {
      sku: `DEM-${code}`, name: `${name}, series ${variant + 1}`, category, brand: brands[(group + part + variant) % brands.length],
      description: `${vehicle} stock segment. Fictional series "${variant + 1}"\nVerify vehicle fitment before sale.`,
      oem: `SAMPLE-OEM-${code}`, manufacturer_part: `SAMPLE-MPN-${code}`, barcode: `DEMO${code}`,
      unit: part % 3 === 0 ? "set" : "piece", condition: "New", min_stock: 3 + variant % 9,
      reorder_qty: 12 + variant % 8, cost_paise: 8500 + group * 7300 + part * 1500 + variant * 620,
      price_paise: 12000 + group * 9800 + part * 2000 + variant * 780,
      mrp_paise: 14500 + group * 10000 + part * 2300 + variant * 850, gst_bps: 1800,
      warranty: "Fictional demo catalogue", opening_quantity: index % 3 === 0 ? 4 : 0,
    };
    return headers.map(column => record[column] ?? "");
  })));
writeFileSync("demo/automotive-parts-750.csv", writeCsv([headers, ...rows]), "utf8");
