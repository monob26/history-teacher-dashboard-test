"use strict";

// The SDK shares its authentication session across tabs. Share only the recovery
// flag with it so a recovery session also stays on the password page after reload.
(() => {
  const recoveryKey = "history-teacher-recovery:" + window.HISTORY_CONFIG.supabaseUrl;
  window.TEACHER_SESSION = Object.freeze({
    recoveryKey,
    recovering: () => localStorage.getItem(recoveryKey) === "1",
    beginRecovery: () => localStorage.setItem(recoveryKey, "1"),
    endRecovery: () => localStorage.removeItem(recoveryKey),
  });
})();
