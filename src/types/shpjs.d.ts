declare module "shpjs" {
  // Reads a zipped shapefile (with its .prj) into GeoJSON, in WGS84.
  const shp: (data: ArrayBuffer | string) => Promise<unknown>;
  export default shp;
}
