/**
 * Registro e inicialização do Service Worker (PWA)
 */
(function initPWAModule(global) {
    function registerServiceWorker() {
        if (!('serviceWorker' in navigator)) return;

        global.addEventListener('load', () => {
            navigator.serviceWorker
                .register('./sw.js')
                .then((reg) => {
                    console.info('[AgroClima:PWA] Service Worker ativo:', reg.scope);
                })
                .catch((err) => {
                    console.warn('[AgroClima:PWA] Registro de Service Worker ignorado:', err);
                });
        });
    }

    registerServiceWorker();
})(window);
