try {
  if (Number(sessionStorage.getItem('cim-referral-confirmation')) > Date.now()) {
    document.getElementById('confirmation-fallback').hidden = true;
    document.getElementById('pending-confirmation').hidden = false;
  }
} catch {
  // Keep the generic guidance if session storage is unavailable.
}
