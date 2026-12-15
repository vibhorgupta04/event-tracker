/**
 * Pending scanned bill:
 *
 *   The event screen's "Scan" shortcut opens the camera, then navigates to
 *   /expense/new. The picked bill cannot ride along as a query param, so it is
 *   stashed here and the form reads it on mount. Memory-only; cleared when
 *   taken.
 */
let pendingBill = null;

/** Remember a bill picked outside the expense form. */
export function setPendingBill(bill) {
  pendingBill = bill || null;
}

/** Take the saved bill (clearing it), or null if there is none. */
export function takePendingBill() {
  const bill = pendingBill;
  pendingBill = null;
  return bill;
}
