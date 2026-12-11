/**
 * Suite de Testes Automatizados - AgroClima
 * Executa testes unitários e de regressão para agronomy, weatherApi e db.
 */
(async function runAgroClimaTests() {
    const resultsEl = document.getElementById('test-results');
    const summaryEl = document.getElementById('test-summary');
    const tests = [];

    function test(name, fn) {
        tests.push({ name, fn });
    }

    function assertEqual(actual, expected, message) {
        if (actual !== expected) {
            throw new Error(`${message || 'Assertion failed'}: esperado "${expected}", recebido "${actual}"`);
        }
    }

    function assertTrue(value, message) {
        if (!value) {
            throw new Error(message || 'Esperado valor verdadeiro');
        }
    }

    const { agronomy, weatherApi, db } = window.AgroClima;

    // --- 1. Testes de Regras Agronômicas (DAMS) ---
    test('DAMS: solo seco e pouca chuva => favoravel', () => {
        const res = agronomy.evaluateDAMS(28, 2);
        assertEqual(res.nivel, 'favoravel', 'DAMS deveria ser favoravel');
    });

    test('DAMS: umidade limite 35% => atencao', () => {
        const res = agronomy.evaluateDAMS(35, 0);
        assertEqual(res.nivel, 'atencao', 'DAMS deveria ser atencao em 35%');
    });

    test('DAMS: chuva acima de 15mm => inadequado', () => {
        const res = agronomy.evaluateDAMS(20, 16);
        assertEqual(res.nivel, 'inadequado', 'DAMS deveria ser inadequado com chuva > 15mm');
    });

    test('DAMS: entradas nulas/NaN não devem retornar favoravel silenciosamente', () => {
        const resNull = agronomy.evaluateDAMS(null, null);
        const resNaN = agronomy.evaluateDAMS(Number.NaN, 0);
        assertEqual(resNull.nivel, 'indisponivel', 'DAMS com null deve retornar indisponivel');
        assertEqual(resNaN.nivel, 'indisponivel', 'DAMS com NaN deve retornar indisponivel');
    });

    // --- 2. Testes de Pulverização ---
    test('Pulverização: vento, temp e umidade ideais => ideal', () => {
        const res = agronomy.evaluateOverallSpraying({ vento: 7, temp: 26, umidade: 65 });
        assertEqual(res.code, 'ideal', 'Pulverização deveria ser ideal');
    });

    test('Pulverização: vento < 3 km/h (inversão térmica) => restrito', () => {
        const res = agronomy.evaluateOverallSpraying({ vento: 1.5, temp: 24, umidade: 70 });
        assertEqual(res.code, 'restrito', 'Vento fraco deveria restringir pulverização');
    });

    test('Pulverização: vento > 15 km/h (deriva severa) => inadequado', () => {
        const res = agronomy.evaluateOverallSpraying({ vento: 18, temp: 24, umidade: 70 });
        assertEqual(res.code, 'inadequado', 'Vento forte deveria tornar inadequado');
    });

    test('Pulverização: null em temperatura/vento não pode ser tratado como 0 (ideal/restrito)', () => {
        const resTemp = agronomy.evaluateTemperature(null);
        const resWind = agronomy.evaluateWind(undefined);
        const resHum = agronomy.evaluateHumidity(Number.NaN);
        assertEqual(resTemp.status, 'indisponivel', 'Temperatura null deve ser indisponivel');
        assertEqual(resWind.status, 'indisponivel', 'Vento undefined deve ser indisponivel');
        assertEqual(resHum.status, 'indisponivel', 'Umidade NaN deve ser indisponivel');
    });

    // --- 3. Testes de Linha do Tempo Horária ---
    test('Timeline: slots com valores nulos na API devem ser marcados como Indisponível (não fabricar dados ideais)', () => {
        const hourly = {
            time: ['2026-12-11T06:00', '2026-12-11T09:00'],
            temperature_2m: [22, null],
            relative_humidity_2m: [75, 60],
            wind_speed_10m: [6, 8],
        };
        const timeline = agronomy.buildDailySprayTimeline(hourly, '2026-12-11T10:00');
        assertEqual(timeline[0].status, 'Ideal', 'Slot 06:00 válido deveria ser Ideal');
        assertEqual(timeline[1].status, 'Indisponível', 'Slot 09:00 com temp null deveria ser Indisponível');
    });

    // --- 4. Testes de weatherApi (resiliência e parsing) ---
    test('weatherApi: mapWeatherCode mapeia códigos WMO conhecidos e desconhecidos', () => {
        assertEqual(weatherApi.mapWeatherCode(0).desc, 'Céu Limpo', 'Código 0');
        assertEqual(weatherApi.mapWeatherCode(95).desc, 'Tempestade', 'Código 95');
        assertEqual(weatherApi.mapWeatherCode(999).desc, 'Nublado', 'Código desconhecido');
    });

    test('weatherApi: resolveCurrentHourIndex não deve quebrar quando soil_moisture_0_to_1cm estiver ausente', () => {
        assertTrue(typeof weatherApi.resolveCurrentHourIndex === 'function', 'resolveCurrentHourIndex deve ser exportada para teste');
        const idx = weatherApi.resolveCurrentHourIndex({ time: ['2026-12-11T10:00'] }, '2026-12-11T10:00');
        assertEqual(idx, 0, 'Deve retornar 0 sem lançar TypeError');
    });

    test('weatherApi: soilVolumeToPercent trata NaN e faz clamp 0..100', () => {
        assertTrue(typeof weatherApi.soilVolumeToPercent === 'function', 'soilVolumeToPercent deve ser exportada para teste');
        assertEqual(weatherApi.soilVolumeToPercent(0.25, 0.1), 50, '0.25 m3/m3 => 50%');
        assertEqual(weatherApi.soilVolumeToPercent(0.8, 0.1), 100, 'Clamp superior 100%');
        assertEqual(weatherApi.soilVolumeToPercent(-0.1, 0.1), 0, 'Clamp inferior 0%');
        assertEqual(weatherApi.soilVolumeToPercent(Number.NaN, 0.2), 40, 'NaN deve usar fallbackVolume');
    });

    // --- 5. Teste de integração de fetchWeatherBundle (com mock de fetch) ---
    test('weatherApi: fetchWeatherBundle processa payload Open-Meteo com timezone=auto', async () => {
        const originalFetch = window.fetch;
        let requestedUrl = '';

        window.fetch = async (url) => {
            requestedUrl = String(url);
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    current: {
                        time: '2026-12-11T12:00',
                        temperature_2m: 27.4,
                        apparent_temperature: 29.1,
                        relative_humidity_2m: 62,
                        wind_speed_10m: 8.2,
                        surface_pressure: 1011,
                        weather_code: 1,
                    },
                    daily: {
                        time: [
                            '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07',
                            '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11',
                            '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15',
                        ],
                        precipitation_sum: [0, 5.2, 0, 12.1, 3.0, 0, 1.5, 4.4, 10.0, 0, 2.0, 0],
                        temperature_2m_max: [30, 29, 31, 28, 29, 30, 31, 32, 27, 28, 29, 30],
                        temperature_2m_min: [19, 18, 20, 19, 18, 19, 20, 21, 19, 18, 19, 20],
                        weather_code: [0, 61, 0, 65, 1, 0, 2, 1, 63, 0, 1, 0],
                    },
                    hourly: {
                        time: ['2026-12-11T06:00', '2026-12-11T12:00'],
                        temperature_2m: [21, 27.4],
                        relative_humidity_2m: [80, 62],
                        wind_speed_10m: [5.0, 8.2],
                        soil_moisture_0_to_1cm: [0.18, 0.20],
                        soil_moisture_9_to_27cm: [0.19, 0.19],
                        soil_moisture_27_to_81cm: [0.22, 0.22],
                    },
                }),
            };
        };

        try {
            const bundle = await weatherApi.fetchWeatherBundle(-18.79, -52.62);
            assertTrue(requestedUrl.includes('timezone=auto'), 'Deve requisitar timezone=auto');
            assertEqual(bundle.climaAtual.temp, 27, 'Temperatura atual arredondada');
            assertEqual(bundle.historicoChuva.length, 7, 'Histórico deve ter 7 dias');
            assertEqual(bundle.previsao.length, 5, 'Previsão deve ter 5 dias');
            assertEqual(bundle.previsao[0].dia, 'Hoje', 'Primeiro dia da previsão deve ser Hoje');
            assertEqual(bundle.soloUmidade.chuvaHoje, 4.4, 'Chuva de hoje deve corresponder a 2026-12-11');
            assertEqual(bundle.soloUmidade.superficie, 40, 'Umidade superficial 0.20 => 40%');
        } finally {
            window.fetch = originalFetch;
        }
    });

    test('weatherApi: fetchLocationName resolve áreas rurais (county/hamlet) e faz fallback em erro', async () => {
        const originalFetch = window.fetch;
        try {
            window.fetch = async () => ({
                ok: true,
                status: 200,
                json: async () => ({
                    address: {
                        county: 'Chapadão do Sul',
                        state: 'Mato Grosso do Sul',
                    },
                }),
            });
            const ruralName = await weatherApi.fetchLocationName(-18.7958, -52.6223);
            assertEqual(ruralName, 'Chapadão do Sul - Mato Grosso do Sul', 'Deve usar county quando city não existir');

            window.fetch = async () => ({ ok: false, status: 429 });
            const fallback = await weatherApi.fetchLocationName(0, -51.06);
            assertEqual(fallback, 'Lat: 0.00, Lon: -51.06', 'Deve retornar coordenadas formatadas em erro HTTP');
        } finally {
            window.fetch = originalFetch;
        }
    });

    test('weatherApi: searchLocations busca endereços no padrão Google e filtra inválidos', async () => {
        const originalFetch = window.fetch;
        try {
            const empty = await weatherApi.searchLocations('a');
            assertEqual(empty.length, 0, 'Consultas curtas (<2 chars) devem retornar vazio');

            window.fetch = async () => ({
                ok: true,
                status: 200,
                json: async () => ([
                    { display_name: 'Chapadão do Sul, MS, Brasil', lat: '-18.7958', lon: '-52.6223' },
                    { display_name: 'Inválido', lat: 'abc', lon: '10' },
                ]),
            });

            const results = await weatherApi.searchLocations('Chapadão do Sul');
            assertEqual(results.length, 1, 'Deve retornar apenas coordenadas válidas');
            assertEqual(results[0].lat, -18.7958, 'Latitude convertida para número');
            assertEqual(results[0].lon, -52.6223, 'Longitude convertida para número');
        } finally {
            window.fetch = originalFetch;
        }
    });

    test('weatherApi: fetchIpLocation usa provedor primário e faz fallback para secundário', async () => {
        const originalFetch = window.fetch;
        try {
            // Primário falha, secundário responde
            let calls = 0;
            window.fetch = async () => {
                calls += 1;
                if (calls === 1) return { ok: false, status: 503 };
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        latitude: '-20.4697',
                        longitude: '-54.6201',
                        city: 'Campo Grande',
                        region: 'Mato Grosso do Sul',
                    }),
                };
            };

            const loc = await weatherApi.fetchIpLocation();
            assertTrue(loc !== null, 'Deve retornar localização do provedor secundário');
            assertEqual(loc.lat, -20.4697, 'Latitude convertida');
            assertEqual(loc.lon, -54.6201, 'Longitude convertida');
            assertEqual(loc.name, 'Campo Grande - Mato Grosso do Sul', 'Nome formatado');

            // Ambos falham
            window.fetch = async () => ({ ok: false, status: 500 });
            const none = await weatherApi.fetchIpLocation();
            assertEqual(none, null, 'Deve retornar null quando todos provedores falharem');
        } finally {
            window.fetch = originalFetch;
        }
    });

    // --- 6. Testes de IndexedDB (db.js) ---
    test('db: contrato da API e persistência (IndexedDB em HTTP/HTTPS)', async () => {
        assertTrue(typeof db.save === 'function', 'db.save deve ser uma função');
        assertTrue(typeof db.get === 'function', 'db.get deve ser uma função');

        if (window.location.protocol === 'file:') {
            // IndexedDB em file:// headless não dispara callbacks de transação
            return;
        }

        const okObj = await db.save('test_key', { temp: 29, nested: [1, 2] });
        assertTrue(okObj, 'db.save deve retornar true para objeto válido');
        const loaded = await db.get('test_key');
        assertEqual(loaded?.temp, 29, 'db.get deve recuperar valor salvo');

        const okUndef = await db.save('test_undef', undefined);
        assertTrue(okUndef, 'db.save(key, undefined) não deve quebrar JSON.parse');
    });

    // Execução
    let passed = 0;
    let failed = 0;

    for (const t of tests) {
        const row = document.createElement('div');
        row.className = 'case';
        try {
            await t.fn();
            passed += 1;
            row.classList.add('pass');
            row.textContent = `PASS: ${t.name}`;
        } catch (err) {
            failed += 1;
            row.classList.add('fail');
            row.textContent = `FAIL: ${t.name} -> ${err.message}`;
        }
        resultsEl.appendChild(row);
    }

    summaryEl.textContent = `Total: ${tests.length} | Passaram: ${passed} | Falharam: ${failed}`;
    summaryEl.className = `summary ${failed === 0 ? 'pass' : 'fail'}`;
    summaryEl.dataset.status = failed === 0 ? 'passed' : 'failed';
    summaryEl.dataset.passed = String(passed);
    summaryEl.dataset.failed = String(failed);
})();
