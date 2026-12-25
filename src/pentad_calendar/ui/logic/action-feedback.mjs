// Confirmed outcomes are explicit. Finishing an operation isn't itself an acknowledgement.
export function actionPhase(pending, error, confirmed) {
  return pending ? 'pending' : error ? 'error' : confirmed ? 'success' : 'idle';
}

export function inkRole(phase) {
  return phase === 'error' ? 'error' : phase === 'success' ? 'success' : 'accent';
}

// One writer per clicked control, not per clipboard value: two equal addresses in two rows may
// have independent receipts. Old and late callbacks cannot update a reused or destroyed row.
export class CopyReceipt {
  constructor() { this.ticket = null; }
  reset() { this.ticket = null; }
  copy(value, writer, publish) {
    if (!value || this.ticket !== null) return false;
    const token = {};
    this.ticket = token;
    publish('pending');
    const finish = reply => {
      if (this.ticket !== token) return;
      this.ticket = null;
      publish(reply && reply.ok === true ? 'success' : 'error');
    };
    if (!writer || !writer(value, finish)) finish(null);
    return true;
  }
}
