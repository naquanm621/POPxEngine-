// NYC Open Data (Socrata) dataset "Parks Permit Areas": the bookable event
// areas inside each park (lawns, plazas, sidewalks...).
const DATASET_URL =
  process.env.NYC_PARKS_DATASET_URL || 'https://data.cityofnewyork.us/resource/c5vm-g2dk.json';

// The only values we ever put in the query. Anything else is rejected, so
// user input can't change the query (the old code pasted the raw string
// into $where, which allowed SoQL injection).
export const BOROUGHS = {
  M: 'Manhattan',
  B: 'Brooklyn',
  Q: 'Queens',
  X: 'Bronx',
  R: 'Staten Island',
};

export class UpstreamError extends Error {}

export function parseBorough(input) {
  const code = String(input ?? '').trim().toUpperCase();
  return Object.hasOwn(BOROUGHS, code) ? code : null;
}

/** Lists NYC Parks permit areas in a borough (code from BOROUGHS). */
export async function discoverNycParkSpaces(boroughCode, { limit = 10, fetchImpl = fetch } = {}) {
  const params = new URLSearchParams({
    // Skip the large multipolygon geometry column.
    $select: 'system,omppropid,gispropnum,name,propertyname,areatype,acres,zipcode',
    $where: `upper(borough)='${boroughCode}'`, // safe: boroughCode is one of BOROUGHS' keys
    $limit: String(Math.min(Math.max(Number(limit) || 10, 1), 50)),
  });

  let response;
  try {
    response = await fetchImpl(`${DATASET_URL}?${params}`, { signal: AbortSignal.timeout(8000) });
  } catch (err) {
    throw new UpstreamError(
      err.name === 'TimeoutError' ? 'NYC Open Data took too long to answer.' : 'NYC Open Data is unreachable right now.',
    );
  }
  if (!response.ok) {
    throw new UpstreamError(`NYC Open Data returned status ${response.status}.`);
  }

  const parks = await response.json();
  return parks.map((area) => ({
    locationId: area.system || area.omppropid || null, // unique per permit area
    parkName: area.propertyname || area.name || 'NYC Parks property',
    areaName: area.name || null,
    borough: BOROUGHS[boroughCode],
    type: area.areatype || null,
    acres: area.acres ? Math.round(Number(area.acres) * 100) / 100 : null,
    zipcode: area.zipcode || null,
  }));
}
