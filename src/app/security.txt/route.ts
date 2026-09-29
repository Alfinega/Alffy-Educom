// Serves /security.txt (also rewritten from /.well-known/security.txt).
// Contact address is provisional — owner to confirm security@alffyeducom.com.
const body = `Contact: mailto:security@alffyeducom.com
Expires: 2027-10-01T00:00:00.000Z
Preferred-Languages: en
Policy: https://alffyeducom.com/security
`;

export function GET() {
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
