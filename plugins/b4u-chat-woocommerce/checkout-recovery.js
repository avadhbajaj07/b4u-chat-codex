document.addEventListener('click', async (event) => {
  const button = event.target.closest('.b4u-checkout-recovery button');
  if (!button) return;
  const fields = button.closest('fieldset');
  const status = fields.querySelector('[role="status"]');
  const phone = fields.querySelector('input[type="tel"]').value;
  const allowed = fields.querySelector('input[type="checkbox"]').checked;
  button.disabled = true;
  status.textContent = 'Saving…';
  try {
    const response = await fetch(b4uCheckoutRecovery.url, {
      method: 'POST',
      credentials: 'same-origin',
      body: new URLSearchParams({
        action: 'b4u_woo_recovery',
        _ajax_nonce: b4uCheckoutRecovery.nonce,
        phone: allowed ? phone : '',
        allowed: allowed ? '1' : '',
      }),
    });
    const result = await response.json();
    status.textContent = typeof result.data === 'string' ? result.data : 'Could not save your preference.';
  } catch {
    status.textContent = 'Could not save your preference. Try again.';
  } finally {
    button.disabled = false;
  }
});
