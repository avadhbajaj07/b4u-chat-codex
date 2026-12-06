document.addEventListener('click', async (event) => {
  const button = event.target.closest('.b4u-checkout-recovery button');
  if (!button) return;
  const fields = button.closest('fieldset');
  const status = fields.querySelector('[role="status"]');
  const phone = fields.querySelector('input[type="tel"]').value;
  const allowed = fields.querySelector('input[type="checkbox"]').checked;
  button.disabled = true;
  status.textContent = b4uCheckoutRecovery.saving;
  try {
    const response = await fetch(b4uCheckoutRecovery.url, {
      method: 'POST',
      credentials: 'same-origin',
      body: new URLSearchParams({
        action: fields.dataset.b4uAction || 'b4u_woo_recovery',
				product: fields.dataset.product || '',
        _ajax_nonce: b4uCheckoutRecovery.nonce,
        phone: allowed || fields.dataset.product ? phone : '',
        allowed: allowed ? '1' : '',
      }),
    });
    const result = await response.json();
    status.textContent = typeof result.data === 'string' ? result.data : b4uCheckoutRecovery.error;
  } catch {
    status.textContent = b4uCheckoutRecovery.error;
  } finally {
    button.disabled = false;
  }
});
