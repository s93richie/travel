const mapHosts = new Set(["www.google.com","google.com","www.google.com.tw","google.com.tw","www.google.co.jp","google.co.jp"]);
const directMapHosts = new Set(["maps.google.com","maps.google.com.tw","maps.google.co.jp"]);

export function parseGoogleMapsLink(value:string) {
  try {
    const url = new URL(value);
    if (url.protocol!=="https:" || url.username || url.password || url.port) return null;
    if (url.hostname==="maps.app.goo.gl" && /^\/[a-z0-9_-]+\/?$/i.test(url.pathname)) return url;
    if (url.hostname==="goo.gl" && /^\/maps\/[a-z0-9_-]+\/?$/i.test(url.pathname)) return url;
    if (mapHosts.has(url.hostname) && /^\/maps(?:\/|$)/.test(url.pathname)) return url;
    if (directMapHosts.has(url.hostname) && /^\/(?:maps(?:\/|$)|$)/.test(url.pathname)) return url;
  } catch {}
  return null;
}

export function googleMapsCoordinates(value:string) {
  const url = parseGoogleMapsLink(value);
  if (!url) return null;
  const pair = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/;
  const query = url.searchParams.get("query") ?? url.searchParams.get("q") ?? "";
  const match = pair.exec(query.trim()) ?? /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)(?:!|$)/.exec(url.pathname);
  if (!match) return null;
  const lat = Number(match[1]), lon = Number(match[2]);
  return Math.abs(lat)<=85 && Math.abs(lon)<=180 ? {lat,lon} : null;
}
