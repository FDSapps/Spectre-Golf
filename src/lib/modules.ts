// The course modules from the Spectre UI mockup, in rail order. Each page
// uses the cards layout; until a data source is connected the cards show
// what they will hold and where it comes from. Card names follow the mockup
// (/mnt/project-files/spectre/ui-mockup/source/pages.py).
import type { IconName } from "@/components/shell/icons";

export type ModuleCard = { title: string; facts: string[]; details: string[] };
export type CourseModule = {
  key: string;
  slug: string;
  label: string;
  short: string;
  icon: IconName;
  blurb: string;
  sources: string[];
  cards: ModuleCard[];
};

export const MODULES: CourseModule[] = [
  {
    key: "intelligence",
    slug: "intelligence",
    label: "Intelligence",
    short: "Intelligence",
    icon: "spark",
    blurb:
      "The morning brief: what changed overnight and what needs doing today, drawn from every connected source.",
    sources: ["Every connected source"],
    cards: [
      {
        title: "Morning brief",
        facts: ["Top priority", "Needs attention", "Updated"],
        details: ["Overnight changes", "Today’s priorities", "Written from"],
      },
      {
        title: "Turf health",
        facts: ["Course score", "Change", "Lowest area"],
        details: ["Greens", "Fairways", "Tees", "Source"],
      },
      {
        title: "Weather today",
        facts: ["High / low", "ET", "Rain chance"],
        details: ["Wind", "Leaf wetness", "Disease risk", "5-day outlook"],
      },
      {
        title: "Water",
        facts: ["Soil moisture", "Tonight’s cycle", "Hand-water"],
        details: ["Driest area", "Water used this month", "Pump status"],
      },
      {
        title: "Crew and work",
        facts: ["On the clock", "Tasks today", "Short staffed"],
        details: ["Yesterday’s labor", "Voice logs", "Next spray"],
      },
      {
        title: "Alerts",
        facts: ["Open", "New overnight", "Oldest"],
        details: ["Equipment", "Inventory", "Lab results"],
      },
    ],
  },
  {
    key: "sensors",
    slug: "sensors",
    label: "Ground Sensors",
    sources: ["Ground sensor network"],
    cards: [
      {
        title: "Greens 1 to 6",
        facts: ["Moisture", "Salinity", "Soil temp"],
        details: ["Range today", "Target band", "Depth", "Last reading"],
      },
      {
        title: "Greens 7 to 9",
        facts: ["Moisture", "Salinity", "Soil temp"],
        details: [
          "Range today",
          "Target band",
          "Dry-down rate",
          "Likely cause",
        ],
      },
      {
        title: "Greens 10 to 18",
        facts: ["Moisture", "Salinity", "Soil temp"],
        details: ["Range today", "Target band", "Depth", "Last reading"],
      },
      {
        title: "Fairways front 9",
        facts: ["Moisture", "Salinity", "Soil temp"],
        details: ["Range today", "Target band", "Driest", "Last reading"],
      },
      {
        title: "Fairways back 9",
        facts: ["Moisture", "Salinity", "Soil temp"],
        details: ["Range today", "Target band", "Wettest", "Last reading"],
      },
      {
        title: "Sensor health",
        facts: ["Online", "Low battery", "Calibrated"],
        details: ["Offline", "Low battery", "Gateway", "Next calibration"],
      },
    ],
    short: "Ground Sensors",
    icon: "sensors",
    blurb: "Soil moisture, salinity and temperature from in-ground probes.",
  },
  {
    key: "model",
    slug: "3d-model",
    label: "3D Model",
    sources: ["Drone LiDAR and photo scans (Elevated Vision / Soaring Lens)"],
    cards: [
      {
        title: "Latest scan",
        facts: ["Flown", "Resolution", "Coverage"],
        details: ["Sensor", "Points", "Previous scan", "Processed"],
      },
      {
        title: "Green contours",
        facts: ["Greens mapped", "Max slope", "Cup-safe area"],
        details: [
          "Steepest",
          "Over 3% slope",
          "Cup-safe low",
          "Change since Apr",
        ],
      },
      {
        title: "Drainage flow",
        facts: ["Low spots", "Holding water", "Catch basins"],
        details: ["Worst", "Contributing area", "Others", "Suggested"],
      },
      {
        title: "Bunkers",
        facts: ["Bunkers", "Thin sand", "Sand to add"],
        details: [
          "Thin faces",
          "Target depth",
          "Washouts since Apr",
          "Estimate",
        ],
      },
      {
        title: "Shade",
        facts: ["Greens over 4 h shade", "Worst", "Season"],
        details: ["Green 15", "Green 11", "Tree work", "Model date"],
      },
      {
        title: "Elevation change",
        facts: ["Compared with", "Settling", "Max change"],
        details: ["Area", "Change", "Elsewhere", "Action"],
      },
    ],
    short: "3D Model",
    icon: "cube",
    blurb:
      "Drone scans: contours, drainage, bunkers, shade and elevation change.",
  },
  {
    key: "weather",
    slug: "weather",
    label: "Weather",
    sources: ["On-site weather station", "Weather forecast service"],
    cards: [
      {
        title: "Today",
        facts: ["High / low", "ET", "Wind"],
        details: ["Humidity", "Sunrise", "UV index", "Dew point"],
      },
      {
        title: "5-day outlook",
        facts: ["Rain chance", "Highs", "Total ET"],
        details: ["Wed", "Thu", "Fri", "Sat to Sun"],
      },
      {
        title: "Rain and ET balance",
        facts: ["7-day rain", "7-day ET", "Balance"],
        details: [
          "30-day rain",
          "30-day ET",
          "Irrigation applied",
          "Normal Oct rain",
        ],
      },
      {
        title: "Leaf wetness",
        facts: ["Last night", "7-night avg", "Dew at"],
        details: ["Started", "Dried", "Threshold", "Nights over"],
      },
      {
        title: "Disease weather",
        facts: ["Dollar spot", "Brown patch", "Pythium"],
        details: ["Model", "Probability", "Last fungicide", "Hot spots"],
      },
      {
        title: "Lightning and frost",
        facts: ["Lightning within 10 mi", "Frost risk", "Heat stress"],
        details: [
          "Siren test",
          "First frost (avg)",
          "Alert contacts",
          "Station health",
        ],
      },
    ],
    short: "Weather",
    icon: "weather",
    blurb:
      "On-site station and forecast: ET, rain balance, leaf wetness and disease weather.",
  },
  {
    key: "stress",
    slug: "stress-maps",
    label: "Stress Maps",
    sources: ["Drone NDVI and thermal flights (Turflogic)"],
    cards: [
      {
        title: "Last flight",
        facts: ["Flown", "NDVI avg", "Canopy temp"],
        details: ["Pilot", "Altitude", "Bands", "Next flight"],
      },
      {
        title: "Hot spots",
        facts: ["High stress", "Moderate", "New this week"],
        details: ["Largest", "Greens", "Fairways", "Cleared since last"],
      },
      {
        title: "Greens",
        facts: ["NDVI avg", "Lowest", "Change"],
        details: ["Green 7", "Green 8", "Green 9", "Others"],
      },
      {
        title: "Fairways",
        facts: ["NDVI avg", "Lowest", "Change"],
        details: ["Fairway 6", "Fairway 12", "Fairway 15", "Best"],
      },
      {
        title: "Thermal",
        facts: ["Canopy vs air", "Hottest", "Flight time"],
        details: ["Green 8", "Green 7", "Fairway 15", "Course avg"],
      },
      {
        title: "14-day trend",
        facts: ["Stress area", "Change", "Flights"],
        details: ["12 Oct", "19 Oct", "26 Oct", "Driver"],
      },
    ],
    short: "Stress Maps",
    icon: "layers",
    blurb:
      "Drone NDVI and thermal maps: hot spots, greens, fairways and trend.",
  },
  {
    key: "irrigation",
    slug: "irrigation",
    label: "Irrigation System",
    sources: ["Central irrigation control", "Pump station data"],
    cards: [
      {
        title: "Tonight’s cycle",
        facts: ["Start", "Depth", "Run time"],
        details: ["Program", "Stations", "Water", "Ends"],
      },
      {
        title: "Pump stations",
        facts: ["Pressure", "Flow peak", "Alarms"],
        details: ["Station A", "Station B", "Last service", "Power use (Oct)"],
      },
      {
        title: "Water use",
        facts: ["October", "Allocation", "Used"],
        details: [
          "Year to date",
          "Annual allocation",
          "Pond level",
          "Cost (Oct)",
        ],
      },
      {
        title: "Heads needing service",
        facts: ["Low pressure", "Stuck or leaking", "Arc out"],
        details: ["15-F-03", "6-F-11", "9-G-02", "3 more"],
      },
      {
        title: "Hand-water list",
        facts: ["Greens", "Hot spots", "Crew"],
        details: ["By", "Amount", "Source", "Assigned"],
      },
      {
        title: "Wetting agent",
        facts: ["Last applied", "Interval", "Next"],
        details: ["Product", "Rate", "Areas", "On hand"],
      },
    ],
    short: "Irrigation",
    icon: "drop",
    blurb:
      "Central control: tonight’s cycle, pumps, water use and heads needing service.",
  },
  {
    key: "geocore",
    slug: "geocore",
    label: "GeoCore Samples",
    sources: ["Soil lab reports (PDF)"],
    cards: [
      {
        title: "Latest report",
        facts: ["Pulled", "Cores", "Lab"],
        details: ["Areas", "Depth", "Received", "Previous"],
      },
      {
        title: "pH",
        facts: ["Greens", "Fairways", "Change"],
        details: ["Lowest", "Highest", "Target", "Lime needed"],
      },
      {
        title: "Organic matter",
        facts: ["Greens avg", "Over 4.5%", "Depth"],
        details: [
          "Greens 3, 7, 8, 11, 14",
          "Target",
          "Sand applied YTD",
          "Suggested",
        ],
      },
      {
        title: "Nutrients",
        facts: ["N", "P / K", "Ca / Mg"],
        details: ["Nitrate N", "Phosphorus", "Potassium", "Calcium"],
      },
      {
        title: "CEC and salinity",
        facts: ["CEC", "EC", "Sodium"],
        details: [
          "Base saturation Ca",
          "Base saturation Mg",
          "Base saturation K",
          "SAR",
        ],
      },
      {
        title: "Physical",
        facts: ["Infiltration", "Lowest", "Firmness"],
        details: ["Target infiltration", "Green 8", "Green 7", "Next test"],
      },
    ],
    short: "GeoCore",
    icon: "core",
    blurb:
      "Soil lab results: pH, organic matter, nutrients and physical tests.",
  },
  {
    key: "fertility",
    slug: "fertility",
    label: "Fertility Program",
    sources: ["Fertility plan (spreadsheet or PDF)", "Soil and tissue results"],
    cards: [
      {
        title: "Greens",
        facts: ["N applied YTD", "Plan YTD", "Per 1000 ft²"],
        details: ["Last app", "Next app", "K applied YTD", "Product cost YTD"],
      },
      {
        title: "Fairways",
        facts: ["N applied YTD", "Plan YTD", "Per 1000 ft²"],
        details: ["Last app", "Next app", "Acres", "Product cost YTD"],
      },
      {
        title: "Tees",
        facts: ["N applied YTD", "Plan YTD", "Per 1000 ft²"],
        details: ["Last app", "Next app", "Acres", "Product cost YTD"],
      },
      {
        title: "Next application",
        facts: ["Areas", "N rate", "Add"],
        details: ["Tank mix", "Crew", "Weather", "Re-entry"],
      },
      {
        title: "Products on hand",
        facts: ["Fertilizer N", "Calcium", "Wetting agent"],
        details: ["Calcium", "Wetting agent", "Supplier", "Lead time"],
      },
      {
        title: "Plan vs results",
        facts: ["Soil report", "Tissue report", "Changes suggested"],
        details: ["1", "2", "Based on", "Approved by"],
      },
    ],
    short: "Fertility",
    icon: "leaf",
    blurb: "Program plan vs applied, next application and products on hand.",
  },
  {
    key: "tissue",
    slug: "tissue",
    label: "Tissue Sampling",
    sources: ["Tissue lab reports (PDF)"],
    cards: [
      {
        title: "Latest pull",
        facts: ["Pulled", "Samples", "Lab"],
        details: ["Areas", "Clippings", "Received", "Previous"],
      },
      {
        title: "Nitrogen",
        facts: ["Greens", "Fairways", "Target"],
        details: ["Sep", "Oct", "Lowest", "Trend"],
      },
      {
        title: "Potassium",
        facts: ["Greens", "Fairways", "Target"],
        details: ["Sep", "Oct", "Lowest", "Trend"],
      },
      {
        title: "Calcium",
        facts: ["Fairways 12 to 14", "Greens", "Target"],
        details: ["Sep", "Oct", "Soil Ca", "Likely"],
      },
      {
        title: "Magnesium",
        facts: ["Greens", "Fairways", "Target"],
        details: ["Sep", "Oct", "Lowest", "Trend"],
      },
      {
        title: "Micronutrients",
        facts: ["Iron", "Manganese", "Zinc"],
        details: ["Mn target", "Fe target", "Copper", "Boron"],
      },
    ],
    short: "Tissue",
    icon: "flask",
    blurb: "Leaf tissue lab results: N, K, Ca, Mg and micronutrients.",
  },
  {
    key: "finance",
    slug: "finance",
    label: "Finance",
    sources: ["Budget spreadsheet or accounting export"],
    cards: [
      {
        title: "Year to date",
        facts: ["Spent", "Budget YTD", "Used"],
        details: ["Annual budget", "Remaining", "Months left", "Last month"],
      },
      {
        title: "Labor",
        facts: ["Spent", "Plan", "Overtime"],
        details: ["Staff", "Hours (Oct)", "Overtime hours", "Short next week"],
      },
      {
        title: "Chemicals and fertilizer",
        facts: ["Spent", "Plan", "Used"],
        details: ["Fungicide", "Fertilizer", "Herbicide / PGR", "Driver"],
      },
      {
        title: "Water and power",
        facts: ["Spent", "Plan", "Used"],
        details: ["Water", "Power", "Gallons YTD", "Rate change"],
      },
      {
        title: "Equipment and parts",
        facts: ["Spent", "Plan", "Open POs"],
        details: ["Parts", "Leases", "Fuel", "Open POs"],
      },
      {
        title: "Materials",
        facts: ["Spent", "Plan", "Sand YTD"],
        details: ["Topdressing sand", "Bunker sand", "Seed and sod", "Other"],
      },
    ],
    short: "Finance",
    icon: "budget",
    blurb: "Year to date spend against plan, by category.",
  },
  {
    key: "equipment",
    slug: "equipment",
    label: "Equipment",
    sources: ["Equipment telematics", "Shop service log"],
    cards: [
      {
        title: "Fleet ready",
        facts: ["Ready", "Down", "Parts on order"],
        details: ["Down", "Back by", "Hours this month", "Fuel (Oct)"],
      },
      {
        title: "Greens mowers",
        facts: ["Units", "Height", "Last grind"],
        details: ["Reels checked", "Next grind", "Hours avg", "Down"],
      },
      {
        title: "Fairway mowers",
        facts: ["Units", "Overdue", "Height"],
        details: ["#3", "#1, #4", "Hours avg", "Down"],
      },
      {
        title: "Sprayers",
        facts: ["Units", "Calibration", "GPS"],
        details: ["Sprayer 1", "Sprayer 2", "Sprayer 3", "Nozzles replaced"],
      },
      {
        title: "Utility vehicles",
        facts: ["Units", "Down", "Batteries"],
        details: ["UTV 7", "Weak batteries", "Hours avg", "Lease ends"],
      },
      {
        title: "Parts on order",
        facts: ["Open orders", "Value", "Next arrival"],
        details: ["Reel assembly", "Drive belt", "Supplier", "Status"],
      },
    ],
    short: "Equipment",
    icon: "tractor",
    blurb: "Fleet readiness, mowers, sprayers, vehicles and parts on order.",
  },
  {
    key: "inventory",
    slug: "inventory",
    label: "Inventory",
    sources: ["Chemical and fertilizer counts", "Purchase orders"],
    cards: [
      {
        title: "Fungicides",
        facts: ["Products", "Below need", "Value on hand"],
        details: ["Chlorothalonil", "Next use", "Supplier", "Lead time"],
      },
      {
        title: "Fertilizers",
        facts: ["Products", "Below need", "Value on hand"],
        details: ["Calcium", "Granular N", "Next use", "Supplier"],
      },
      {
        title: "Wetting agents",
        facts: ["On hand", "Needed", "Next use"],
        details: ["Rate", "Areas", "Last order", "Cost per gal"],
      },
      {
        title: "Growth regulators",
        facts: ["On hand", "Needed", "Next use"],
        details: ["Interval", "Areas", "Reorder at", "Value on hand"],
      },
      {
        title: "Sand and seed",
        facts: ["Topdressing sand", "Bunker sand", "Seed"],
        details: ["Next topdress", "Bunker refill", "Seed type", "Sod"],
      },
      {
        title: "Fuel and parts",
        facts: ["Diesel", "Gas", "Parts on order"],
        details: ["Fuel delivery", "Oil and filters", "Bedknives", "Open POs"],
      },
    ],
    short: "Inventory",
    icon: "box",
    blurb:
      "Chemical room, fertilizer barn and shop stock against what’s needed.",
  },
  {
    key: "staff",
    slug: "labor",
    label: "Staff",
    sources: ["Time clock", "Crew schedule"],
    cards: [
      {
        title: "Today",
        facts: ["On the clock", "Out", "Start"],
        details: [
          "Greens",
          "Fairways and rough",
          "Bunkers",
          "Spray, hand-water, shop",
        ],
      },
      {
        title: "Greens crew",
        facts: ["Crew", "Lead", "Hours this week"],
        details: ["Mowing", "Hand-water", "Cups", "Rolling"],
      },
      {
        title: "Fairways and rough",
        facts: ["Crew", "Lead", "Hours this week"],
        details: ["Fairways", "Rough", "Divots", "Down mower"],
      },
      {
        title: "Spray techs",
        facts: ["Licensed", "Expiring", "Next spray"],
        details: ["J. Ortiz", "K. Bell", "S. Park", "Credits needed"],
      },
      {
        title: "Next week",
        facts: ["Shifts", "Filled", "Gap"],
        details: ["Mon 3", "Tue 4", "Seasonal ending", "Suggested"],
      },
      {
        title: "Hours and overtime",
        facts: ["Hours (Oct)", "Overtime", "Overtime rate"],
        details: ["Budget OT", "Most OT", "PTO booked", "Labor cost YTD"],
      },
    ],
    short: "Staff",
    icon: "badge",
    blurb: "Crew on the clock, schedule gaps, licenses and hours.",
  },
  {
    key: "schedules",
    slug: "schedules",
    label: "Schedules",
    sources: ["Course calendar", "Spray records"],
    cards: [
      {
        title: "This week",
        facts: ["On track", "Short staffed", "Weather risk"],
        details: ["Wed 29", "Thu 30", "Fri 31", "Mon 3 / Tue 4"],
      },
      {
        title: "Spray schedule",
        facts: ["Next spray", "Area", "Window"],
        details: ["Product", "Applicator", "Wind limit", "Re-entry"],
      },
      {
        title: "Mowing rotation",
        facts: ["Greens", "Fairways", "Rough"],
        details: [
          "Greens height",
          "Fairway height",
          "Pattern change",
          "Down mower",
        ],
      },
      {
        title: "Cultural practices",
        facts: ["Verticut + topdress", "Aerify greens", "Overseed"],
        details: ["Verticut depth", "Topdress", "Greens closed", "Crew needed"],
      },
      {
        title: "Events",
        facts: ["Member-guest", "Outing", "Shotgun start"],
        details: [
          "Green speed target",
          "Cup plan",
          "Course prep",
          "Extra crew",
        ],
      },
      {
        title: "Closures and windows",
        facts: ["Greens closed", "Irrigation audit", "Cart path only"],
        details: [
          "Golf shop notified",
          "Tee sheet blocked",
          "Member email",
          "Next closure",
        ],
      },
    ],
    short: "Schedules",
    icon: "calendar",
    blurb: "Course work, sprays, cultural practices, events and closures.",
  },
];

// The course rail (Michael, Dec 13 2026). Layout is its own map page; the
// other modules keep their pages but are off the rail for now.
export const RAIL = [
  "intelligence",
  "schedules",
  "layout",
  "integrations",
  "weather",
  "fertility",
  "finance",
  "equipment",
  "inventory",
] as const;

export const LAYOUT_MODULE = {
  slug: "layout",
  short: "Layout",
  icon: "map" as IconName,
};
// Integrations is the data sources page (connections and file imports).
export const INTEGRATIONS_MODULE = {
  slug: "data",
  short: "Integrations",
  icon: "plug" as IconName,
};

export const findModule = (slug: string) =>
  MODULES.find((m) => m.slug === slug);
