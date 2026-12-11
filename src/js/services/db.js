/**
 * Módulo de Persistência Offline (IndexedDB)
 * Armazena localização e último pacote climático para uso sem conexão no campo.
 */
(function initDBModule(global) {
    const DB_NAME = 'AgroClimaDB';
    const DB_VERSION = 1;
    const STORE_NAME = 'agro_store';

    function openDB() {
        return new Promise((resolve, reject) => {
            if (!('indexedDB' in global)) {
                reject(new Error('IndexedDB não suportado neste navegador.'));
                return;
            }

            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME);
                }
            };

            request.onsuccess = (event) => resolve(event.target.result);
            request.onerror = (event) => reject(event.target.error);
        });
    }

    async function save(key, value) {
        let db = null;
        try {
            db = await openDB();
            // Remove Proxies reativos do Vue 3 para evitar DataCloneError no IndexedDB
            const rawValue = value === undefined ? null : JSON.parse(JSON.stringify(value));

            return await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).put(rawValue, key);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => reject(tx.error);
            });
        } catch (err) {
            console.warn(`[AgroClima:DB] Falha ao salvar chave "${key}":`, err);
            return false;
        } finally {
            if (db) db.close();
        }
    }

    async function get(key) {
        let db = null;
        try {
            db = await openDB();

            return await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, 'readonly');
                const req = tx.objectStore(STORE_NAME).get(key);
                req.onsuccess = () => resolve(req.result ?? null);
                req.onerror = () => reject(req.error);
            });
        } catch (err) {
            console.warn(`[AgroClima:DB] Falha ao ler chave "${key}":`, err);
            return null;
        } finally {
            if (db) db.close();
        }
    }

    global.AgroClima = global.AgroClima || {};
    global.AgroClima.db = { save, get };
})(window);
