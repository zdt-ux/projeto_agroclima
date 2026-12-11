/**
 * Módulo de Integração Climática e Geocodificação
 * Consome Open-Meteo (previsão, histórico de chuva e umidade do solo)
 * e Nominatim / OpenStreetMap (geocodificação reversa).
 */
(function initWeatherApiModule(global) {
    const OPEN_METEO_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
    const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/reverse';
    const NOMINATIM_SEARCH_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
    const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    async function fetchWithTimeout(url, timeoutMs = 10000) {
        const controller = new AbortController();
        const timerId = setTimeout(() => controller.abort(), timeoutMs);
        try {
            return await fetch(url, { signal: controller.signal });
        } finally {
            clearTimeout(timerId);
        }
    }

    function mapWeatherCode(code) {
        if (code === 0) return { desc: 'Céu Limpo', icone: 'fa-solid fa-sun', cor: 'text-amber-500', heroCor: 'text-amber-300' };
        if ([1, 2, 3].includes(code)) return { desc: 'Parcialmente Nublado', icone: 'fa-solid fa-cloud-sun', cor: 'text-amber-500', heroCor: 'text-amber-200' };
        if ([45, 48].includes(code)) return { desc: 'Nevoeiro', icone: 'fa-solid fa-smog', cor: 'text-slate-500', heroCor: 'text-slate-100' };
        if ([51, 53, 55, 61, 63].includes(code)) return { desc: 'Chuva Leve a Moderada', icone: 'fa-solid fa-cloud-rain', cor: 'text-sky-500', heroCor: 'text-sky-100' };
        if ([65, 80, 81, 82].includes(code)) return { desc: 'Chuva Forte', icone: 'fa-solid fa-cloud-showers-heavy', cor: 'text-blue-600', heroCor: 'text-white' };
        if ([95, 96, 99].includes(code)) return { desc: 'Tempestade', icone: 'fa-solid fa-cloud-bolt', cor: 'text-purple-600', heroCor: 'text-amber-300' };
        return { desc: 'Nublado', icone: 'fa-solid fa-cloud', cor: 'text-slate-500', heroCor: 'text-slate-100' };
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

        if (!Array.isArray(hourly.soil_moisture_0_to_1cm)) {
            return 0;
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
        const hasValidValue = value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
        const safeVal = hasValidValue ? Number(value) : fallbackVolume;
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
            timezone: 'auto',
        });

        const response = await fetchWithTimeout(`${OPEN_METEO_ENDPOINT}?${params.toString()}`, 10000);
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
                icone: `${wInfo.icone} ${wInfo.heroCor}`,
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
            const currentDayISO = data?.current?.time?.slice(0, 10);
            const matchedTodayIdx = currentDayISO ? times.indexOf(currentDayISO) : -1;
            const todayIdx = matchedTodayIdx !== -1 ? matchedTodayIdx : Math.min(7, Math.max(0, times.length - 1));

            // Últimos 7 dias anteriores ao dia atual
            const historyStart = Math.max(0, todayIdx - 7);
            for (let i = historyStart; i < todayIdx; i += 1) {
                if (times[i]) {
                    const dObj = new Date(`${times[i]}T12:00:00`);
                    historicoChuva.push({
                        dia: DIAS_SEMANA[dObj.getDay()],
                        data: times[i].split('-').reverse().slice(0, 2).join('/'),
                        valor: Number((precip[i] || 0).toFixed(1)),
                    });
                }
            }

            chuvaHoje = Number((precip[todayIdx] || 0).toFixed(1));

            // Hoje + próximos 4 dias
            const forecastEnd = Math.min(times.length, todayIdx + 5);
            for (let i = todayIdx; i < forecastEnd; i += 1) {
                if (times[i]) {
                    const dObj = new Date(`${times[i]}T12:00:00`);
                    const w = mapWeatherCode(codes[i]);
                    previsao.push({
                        dia: i === todayIdx ? 'Hoje' : DIAS_SEMANA[dObj.getDay()],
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
                'accept-language': 'pt-BR',
            });
            const res = await fetchWithTimeout(`${NOMINATIM_ENDPOINT}?${params.toString()}`, 6000);
            if (!res.ok) return fallbackLabel;

            const data = await res.json();
            if (data?.address) {
                const addr = data.address;
                const city = addr.city || addr.town || addr.municipality || addr.village || addr.county || addr.hamlet || addr.suburb;
                const state = addr.state;
                if (city) {
                    return state ? `${city} - ${state}` : city;
                }
                if (state) {
                    return state;
                }
            }
        } catch (err) {
            console.warn('[AgroClima:Geo] Falha na geocodificação reversa:', err);
        }
        return fallbackLabel;
    }

    async function searchLocations(query) {
        const trimmed = String(query || '').trim();
        if (trimmed.length < 2) return [];

        const params = new URLSearchParams({
            format: 'json',
            q: trimmed,
            limit: '5',
            'accept-language': 'pt-BR',
        });

        const res = await fetchWithTimeout(`${NOMINATIM_SEARCH_ENDPOINT}?${params.toString()}`, 6000);
        if (!res.ok) {
            throw new Error(`Busca de localização falhou com HTTP ${res.status}`);
        }

        const data = await res.json();
        if (!Array.isArray(data)) return [];

        return data
            .map((item) => ({
                name: item.display_name || trimmed,
                lat: Number(item.lat),
                lon: Number(item.lon),
            }))
            .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lon));
    }

    async function fetchIpLocation() {
        const providers = [
            {
                url: 'https://ipwho.is/',
                parse: (d) => (d?.success !== false ? { lat: Number(d.latitude), lon: Number(d.longitude), city: d.city, region: d.region } : null),
            },
            {
                url: 'https://get.geojs.io/v1/ip/geo.json',
                parse: (d) => ({ lat: Number(d?.latitude), lon: Number(d?.longitude), city: d?.city, region: d?.region }),
            },
        ];

        for (const provider of providers) {
            try {
                const res = await fetchWithTimeout(provider.url, 5000);
                if (!res.ok) continue;
                const data = await res.json();
                const parsed = provider.parse(data);
                if (parsed && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lon)) {
                    const label = parsed.city
                        ? (parsed.region ? `${parsed.city} - ${parsed.region}` : parsed.city)
                        : null;
                    return {
                        lat: parsed.lat,
                        lon: parsed.lon,
                        name: label,
                        source: 'ip',
                    };
                }
            } catch (err) {
                console.warn('[AgroClima:Geo] Falha no provedor IP:', provider.url, err);
            }
        }

        return null;
    }

    global.AgroClima = global.AgroClima || {};
    global.AgroClima.weatherApi = {
        mapWeatherCode,
        resolveCurrentHourIndex,
        soilVolumeToPercent,
        fetchWeatherBundle,
        fetchLocationName,
        searchLocations,
        fetchIpLocation,
    };
})(window);
