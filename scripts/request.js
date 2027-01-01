// Reads the JSON body of a request, for the endpoints that change the content files.
const MAX_BODY = 1_000_000;

// A JSON body cannot be sent from another site without a preflight, which this server refuses.
export const isJson = (req) => /^application\/json\b/.test(req.headers["content-type"] ?? "");

export async function readBody(req) {
  let body = "";
  req.setEncoding("utf8"); // so a character split across two chunks stays whole
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_BODY) throw new Error("request too large");
  }
  return JSON.parse(body);
}
