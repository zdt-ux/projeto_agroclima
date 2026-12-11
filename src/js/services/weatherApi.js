/**
 * Módulo de Integração Climática e Geocodificação
 * Consome Open-Meteo (previsão, histórico de chuva e umidade do solo)
 * e Nominatim / OpenStreetMap (geocodificação reversa).
 */
(function initWeatherApiModule(global) {
    const OPEN_METEO_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
    const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/reverse';
    const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    function mapWeatherCode(code) {
        if (code === 0) return { desc: 'Céu Limpo', icone: 'fa-solid fa-sun', cor: 'text-yellow-400' };
        if ([1, 2, 3].includes(code)) return { desc: 'Parcialmente Nublado', icone: 'fa-solid fa-cloud-sun', cor: 'text-yellow-300' };
        if ([45, 48].includes(code)) return { desc: 'Nevoeiro', icone: 'fa-solid fa-smog', cor: 'text-gray-400' };
        if ([51, 53, 55, 61, 63].includes(code)) return { desc: 'Chuva Leve a Moderada', icone: 'fa-solid fa-cloud-rain', cor: 'text-blue-400' };
        if ([65, 80, 81, 82].includes(code)) return { desc: 'Chuva Forte', icone: 'fa-solid fa-cloud-showers-heavy', cor: 'text-blue-600' };
        if ([95, 96, 99].includes(code)) return { desc: 'Tempestade', icone: 'fa-solid fa-cloud-bolt', cor: 'text-purple-500' };
        return { desc: 'Nublado', icone: 'fa-solid fa-cloud', cor: 'text-gray-400' };
    }

    /**
     * Encontra o índice horário correspondente à hora atual retornada pela API
     * (evita ler o índice 0 que pertence a 7 dias atrás devido ao past_days=7).
     */
    function resolveCurrentHourIndex(hourly, currentTimeISO) {
        if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0) {
            return 0;
        }

        if (currentTimeISO) {
            const hourPrefix = currentTimeISO.slice(0, 13); // YYYY-MM-DDTHH
            const exactIdx = hourly.time.findIndex((t) => t.startsWith(hourPrefix));
            if (exactIdx !== -1 && hourly.soil_moisture_0_to_1cm?.[exactIdx] != null) {
                return exactIdx;
            }
        }

        // Fallback: último registro válido disponível até o momento
        for (let i = hourly.soil_moisture_0_to_1cm.length - 1; i >= 0; i -= 1) {
            if (hourly.soil_moisture_0_to_1cm[i] != null) {
                return i;
            }
        }

        return 0;
    }

    /**
     * Converte umidade volumétrica do solo (m³/m³, faixa típica 0.0 a 0.5)
     * para escala percentual relativa (0% a 100%).
     */
    function soilVolumeToPercent(value, fallbackVolume) {
        const safeVal = value ?? fallbackVolume;
        return Math.max(0, Math.min(Math.round(safeVal * 200), 100));
    }

    async function fetchWeatherBundle(lat, lon) {
        const params = new URLSearchParams({
            latitude: String(lat),
            longitude: String(lon),
            current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,surface_pressure,wind_speed_10m,weather_code',
            hourly: 'temperature_2m,relative_humidity_2m,wind_speed_10m,soil_moisture_0_to_1cm,soil_moisture_9_to_27cm,soil_moisture_27_to_81cm',
            daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum',
            past_days: '7',
            forecast_days: '6',
            timezone: 'America/Sao_Paulo',
        });

        const response = await fetch(`${OPEN_METEO_ENDPOINT}?${params.toString()}`);
        if (!response.ok) {
            throw new Error(`Open-Meteo respondeu com HTTP ${response.status}`);
        }

        const data = await response.json();
        const agronomy = global.AgroClima.agronomy;

        let climaAtual = null;
        let pulverizacaoDados = null;
        if (data?.current) {
            const c = data.current;
            const wInfo = mapWeatherCode(c.weather_code);
            climaAtual = {
                temp: Math.round(c.temperature_2m),
                sensacao: Math.round(c.apparent_temperature),
                umidade: Math.round(c.relative_humidity_2m),
                vento: Math.round(c.wind_speed_10m * 10) / 10,
                pressao: Math.round(c.surface_pressure),
                descricao: wInfo.desc,
                icone: `${wInfo.icone} ${wInfo.cor}`,
            };

            pulverizacaoDados = {
                vento: climaAtual.vento,
                temp: climaAtual.temp,
                umidade: climaAtual.umidade,
            };
        }

        const historicoChuva = [];
        const previsao = [];
        let chuvaHoje = 0;

        if (data?.daily?.time) {
            const { time: times, precipitation_sum: precip, temperature_2m_max: maxs, temperature_2m_min: mins, weather_code: codes } = data.daily;

            // Índices 0..6 representam os últimos 7 dias (past_days=7)
            for (let i = 0; i < 7; i += 1) {
                if (times[i]) {
                    const dObj = new Date(`${times[i]}T12:00:00`);
                    historicoChuva.push({
                        dia: DIAS_SEMANA[dObj.getDay()],
                        data: times[i].split('-').reverse().slice(0, 2).join('/'),
                        valor: Number((precip[i] || 0).toFixed(1)),
                    });
                }
            }

            // Índice 7 representa o dia atual
            chuvaHoje = Number((precip[7] || 0).toFixed(1));

            // Índices 7..11 representam hoje + próximos 4 dias
            for (let i = 7; i < 12; i += 1) {
                if (times[i]) {
                    const dObj = new Date(`${times[i]}T12:00:00`);
                    const w = mapWeatherCode(codes[i]);
                    previsao.push({
                        dia: i === 7 ? 'Hoje' : DIAS_SEMANA[dObj.getDay()],
                        max: Math.round(maxs[i]),
                        min: Math.round(mins[i]),
                        chuva: Number((precip[i] || 0).toFixed(1)),
                        icone: w.icone,
                        cor: w.cor,
                    });
                }
            }
        }

        const soloUmidade = {
            superficie: 42,
            raiz: 35,
            fundo: 34,
            chuvaHoje,
        };

        if (data?.hourly?.soil_moisture_0_to_1cm) {
            const idx = resolveCurrentHourIndex(data.hourly, data.current?.time);
            soloUmidade.superficie = soilVolumeToPercent(data.hourly.soil_moisture_0_to_1cm[idx], 0.21);
            soloUmidade.raiz = soilVolumeToPercent(data.hourly.soil_moisture_9_to_27cm?.[idx], 0.18);
            soloUmidade.fundo = soilVolumeToPercent(data.hourly.soil_moisture_27_to_81cm?.[idx], 0.17);
        }

        const referenceDate = data?.current?.time || data?.daily?.time?.[7] || new Date().toISOString();
        const janelaPulverizacao = agronomy.buildDailySprayTimeline(data?.hourly, referenceDate);

        return {
            climaAtual,
            previsao,
            historicoChuva,
            soloUmidade,
            pulverizacaoDados,
            janelaPulverizacao,
            updatedAt: new Date().toISOString(),
        };
    }

    async function fetchLocationName(lat, lon) {
        const fallbackLabel = `Lat: ${lat.toFixed(2)}, Lon: ${lon.toFixed(2)}`;
        try {
            const params = new URLSearchParams({
                format: 'json',
                lat: String(lat),
                lon: String(lon),
                zoom: '10',
            });
            const res = await fetch(`${NOMINATIM_ENDPOINT}?${params.toString()}`);
            if (!res.ok) return fallbackLabel;

            const data = await res.json();
            if (data?.address) {
                const city = data.address.city || data.address.town || data.address.municipality || data.address.village;
                const state = data.address.state;
                if (city) {
                    return state ? `${city} - ${state}` : city;
                }
            }
        } catch (err) {
            console.warn('[AgroClima:Geo] Falha na geocodificação reversa:', err);
        }
        return fallbackLabel;
    }

    global.AgroClima = global.AgroClima || {};
    global.AgroClima.weatherApi = {
        mapWeatherCode,
        fetchWeatherBundle,
        fetchLocationName,
    };
})(window);
