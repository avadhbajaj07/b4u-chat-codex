export function POST() {
  return Response.json(
    { error: 'Wallet top-ups have been retired. Manage WhatsApp payment methods in Meta.' },
    { status: 410 },
  );
}

export const PATCH = POST;
