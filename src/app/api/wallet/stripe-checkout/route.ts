export function POST() {
  return Response.json(
    { error: 'Wallet checkout has been retired. Manage WhatsApp payment methods in Meta.' },
    { status: 410 },
  );
}
