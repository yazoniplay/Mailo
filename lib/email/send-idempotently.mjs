export async function sendIdempotently({
  requestHash,
  reserve,
  claimFailed,
  send,
  markSent,
  markFailed,
}) {
  const reservation = await reserve();
  let ownsReservation = reservation.created === true;
  if (!ownsReservation) {
    if (reservation.requestHash !== requestHash) return { status: "conflict" };
    if (reservation.status === "unconfirmed") return { status: "unconfirmed" };
    if (reservation.status === "sent") {
      return { status: "sent", messageId: reservation.messageId ?? null, replayed: true };
    }
    if (reservation.status !== "failed" || !await claimFailed()) {
      return { status: "pending" };
    }
    ownsReservation = true;
  }

  if (!ownsReservation) return { status: "pending" };
  const providerResult = await send();
  if (!providerResult.ok) {
    if (providerResult.definitiveFailure) {
      await markFailed(providerResult.errorStatus ?? null);
      return { status: "failed", errorStatus: providerResult.errorStatus ?? null };
    }
    return { status: "pending" };
  }

  await markSent(providerResult.messageId ?? null);
  return { status: "sent", messageId: providerResult.messageId ?? null, replayed: false };
}
