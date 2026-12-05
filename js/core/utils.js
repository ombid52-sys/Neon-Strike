/* Shared Safe Escaping & Utility Helpers */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
  }


  ns.escapeHtml = escapeHtml;
})();
