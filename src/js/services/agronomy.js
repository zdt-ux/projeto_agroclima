/**
 * Módulo de Regras Agronômicas (Funções Puras)
 * - DAMS (Disponibilidade de Água e Manejo de Solo - inspirado no INMET/SISDAGRO)
 * - Avaliação de Condições de Pulverização (Deriva, Inversão Térmica e Evaporação)
 * - Classificação visual de umidade do solo e janelas horárias de aplicação
 */
(function initAgronomyModule(global) {
    const SPRAY_SLOTS = ['06:00', '09:00', '12:00', '15:00', '18:00', '21:00'];

    function isValidNumber(value) {
        return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
    }

    /**
     * Avalia a aptidão de tráfego de maquinário no solo (modelo DAMS).
     */
    function evaluateDAMS(superficieUmidade, chuvaHoje) {
        if (!isValidNumber(superficieUmidade) || !isValidNumber(chuvaHoje)) {
            return {
                nivel: 'indisponivel',
                titulo: 'Aptidão de Manejo (DAMS): Dados Indisponíveis',
                texto: 'Sem leitura válida de umidade do solo ou precipitação para classificar o tráfego.',
                bgClass: 'bg-gray-50 border-gray-200',
                iconClass: 'fa-solid fa-circle-question text-gray-400',
                titleClass: 'text-gray-800',
                textClass: 'text-gray-600',
            };
        }

        const umidade = Number(superficieUmidade);
        const chuva = Number(chuvaHoje);

        if (chuva > 15 || umidade >= 48) {
            return {
                nivel: 'inadequado',
                titulo: 'Aptidão de Manejo (DAMS): Inadequado (Risco Alto)',
                texto: 'Solo excessivamente úmido ou precipitação elevada hoje. Alto risco de compactação severa do solo pelo trânsito de maquinário pesado.',
                bgClass: 'bg-red-50 border-red-200',
                iconClass: 'fa-solid fa-circle-xmark text-red-500',
                titleClass: 'text-red-800',
                textClass: 'text-red-700',
            };
        }

        if (umidade >= 35 || chuva > 5) {
            return {
                nivel: 'atencao',
                titulo: 'Aptidão de Manejo (DAMS): Atenção (Tráfego Restrito)',
                texto: 'Umidade do solo moderada. Risco de compactação leve. Avalie o peso do maquinário e a calibragem dos pneus antes da operação.',
                bgClass: 'bg-amber-50 border-amber-200',
                iconClass: 'fa-solid fa-circle-exclamation text-amber-500',
                titleClass: 'text-amber-800',
                textClass: 'text-amber-700',
            };
        }

        return {
            nivel: 'favoravel',
            titulo: 'Aptidão de Manejo (DAMS): Favorável (Livre)',
            texto: 'Condições ideais de friabilidade e umidade superficial para entrada de tratores, plantadeiras e pulverizadores sem risco estrutural.',
            bgClass: 'bg-green-50 border-green-200',
            iconClass: 'fa-solid fa-circle-check text-green-600',
            titleClass: 'text-green-800',
            textClass: 'text-green-700',
        };
    }

    function unavailableParam(label = 'Sem leitura') {
        return {
            status: 'indisponivel',
            label,
            borderClass: 'border-gray-200 bg-gray-50',
            textClass: 'text-gray-500',
        };
    }

    function evaluateWind(velocidadeKmh) {
        if (!isValidNumber(velocidadeKmh)) return unavailableParam();
        const vento = Number(velocidadeKmh);
        if (vento < 3) {
            return {
                status: 'restrito',
                label: 'Vento muito fraco (Risco de inversão)',
                borderClass: 'border-yellow-300 bg-yellow-50',
                textClass: 'text-yellow-700',
            };
        }
        if (vento <= 10) {
            return {
                status: 'ideal',
                label: 'Ideal',
                borderClass: 'border-green-300 bg-green-50',
                textClass: 'text-green-700',
            };
        }
        if (vento <= 15) {
            return {
                status: 'restrito',
                label: 'Atenção (Risco de deriva)',
                borderClass: 'border-yellow-300 bg-yellow-50',
                textClass: 'text-yellow-700',
            };
        }
        return {
            status: 'inadequado',
            label: 'Inadequado (Deriva severa)',
            borderClass: 'border-red-300 bg-red-50',
            textClass: 'text-red-700',
        };
    }

    function evaluateTemperature(tempC) {
        if (!isValidNumber(tempC)) return unavailableParam();
        if (Number(tempC) <= 30) {
            return {
                status: 'ideal',
                label: 'Ideal',
                borderClass: 'border-green-300 bg-green-50',
                textClass: 'text-green-700',
            };
        }
        return {
            status: 'inadequado',
            label: 'Inadequado (Evaporação alta)',
            borderClass: 'border-red-300 bg-red-50',
            textClass: 'text-red-700',
        };
    }

    function evaluateHumidity(umidadePct) {
        if (!isValidNumber(umidadePct)) return unavailableParam();
        if (Number(umidadePct) >= 55) {
            return {
                status: 'ideal',
                label: 'Ideal',
                borderClass: 'border-green-300 bg-green-50',
                textClass: 'text-green-700',
            };
        }
        return {
            status: 'inadequado',
            label: 'Inadequado (Gotas evaporam)',
            borderClass: 'border-red-300 bg-red-50',
            textClass: 'text-red-700',
        };
    }

    function evaluateOverallSpraying({ vento, temp, umidade }) {
        const w = evaluateWind(vento);
        const t = evaluateTemperature(temp);
        const h = evaluateHumidity(umidade);

        const statuses = [w.status, t.status, h.status];

        if (statuses.includes('inadequado')) {
            return {
                code: 'inadequado',
                status: 'Inadequado',
                bgClass: 'bg-red-100',
                barClass: 'bg-red-500',
                textClass: 'text-red-600',
                icon: 'fa-solid fa-xmark',
                motivos: [w, t, h].filter((item) => item.status !== 'ideal').map((item) => item.label),
            };
        }

        if (statuses.every((s) => s === 'ideal')) {
            return {
                code: 'ideal',
                status: 'Ideal',
                bgClass: 'bg-green-100',
                barClass: 'bg-green-500',
                textClass: 'text-green-600',
                icon: 'fa-solid fa-check',
                motivos: ['Parâmetros dentro da faixa recomendada'],
            };
        }

        if (statuses.includes('indisponivel')) {
            return {
                code: 'indisponivel',
                status: 'Indisponível',
                bgClass: 'bg-gray-100',
                barClass: 'bg-gray-400',
                textClass: 'text-gray-600',
                icon: 'fa-solid fa-circle-question',
                motivos: [w, t, h].filter((item) => item.status !== 'ideal').map((item) => item.label),
            };
        }

        return {
            code: 'restrito',
            status: 'Restrito',
            bgClass: 'bg-yellow-100',
            barClass: 'bg-yellow-400',
            textClass: 'text-yellow-600',
            icon: 'fa-solid fa-exclamation',
            motivos: [w, t, h].filter((item) => item.status !== 'ideal').map((item) => item.label),
        };
    }

    function getSoilColor(pct) {
        if (!isValidNumber(pct)) return { text: 'text-gray-500', bar: 'bg-gray-300' };
        const valor = Number(pct);
        if (valor < 25) return { text: 'text-red-500', bar: 'bg-red-500' };
        if (valor <= 45) return { text: 'text-amber-500', bar: 'bg-amber-500' };
        return { text: 'text-green-600', bar: 'bg-green-500' };
    }

    function getDefaultSprayTimeline() {
        return [
            { hora: '06:00', status: 'Ideal', barClass: 'bg-green-500', tooltip: '06:00 — Ideal (dados demonstrativos)' },
            { hora: '09:00', status: 'Restrito', barClass: 'bg-yellow-400', tooltip: '09:00 — Restrito: vento aumentando (dados demonstrativos)' },
            { hora: '12:00', status: 'Inadequado', barClass: 'bg-red-500', tooltip: '12:00 — Inadequado: temperatura elevada (dados demonstrativos)' },
            { hora: '15:00', status: 'Inadequado', barClass: 'bg-red-500', tooltip: '15:00 — Inadequado: temperatura alta e baixa umidade (dados demonstrativos)' },
            { hora: '18:00', status: 'Ideal', barClass: 'bg-green-500', tooltip: '18:00 — Ideal (dados demonstrativos)' },
            { hora: '21:00', status: 'Ideal', barClass: 'bg-green-500', tooltip: '21:00 — Ideal (dados demonstrativos)' },
        ];
    }

    /**
     * Calcula a janela de pulverização de hoje a partir da previsão horária da Open-Meteo.
     */
    function buildDailySprayTimeline(hourly, referenceDateISO) {
        if (!hourly || !Array.isArray(hourly.time) || !referenceDateISO) {
            return getDefaultSprayTimeline();
        }

        const todayPrefix = referenceDateISO.slice(0, 10); // YYYY-MM-DD

        return SPRAY_SLOTS.map((hora) => {
            const targetStamp = `${todayPrefix}T${hora}`;
            const idx = hourly.time.indexOf(targetStamp);

            if (idx === -1) {
                return {
                    hora,
                    status: 'Indisponível',
                    barClass: 'bg-gray-300',
                    tooltip: `${hora} — Sem previsão horária disponível`,
                };
            }

            const rawTemp = hourly.temperature_2m?.[idx];
            const rawHumidity = hourly.relative_humidity_2m?.[idx];
            const rawWind = hourly.wind_speed_10m?.[idx];

            if (!isValidNumber(rawTemp) || !isValidNumber(rawHumidity) || !isValidNumber(rawWind)) {
                return {
                    hora,
                    status: 'Indisponível',
                    barClass: 'bg-gray-300',
                    tooltip: `${hora} — Dados horários incompletos para este horário`,
                };
            }

            const temp = Math.round(Number(rawTemp));
            const umidade = Math.round(Number(rawHumidity));
            const vento = Math.round(Number(rawWind) * 10) / 10;

            const result = evaluateOverallSpraying({ vento, temp, umidade });
            const resumo = `${temp}°C | Umidade ${umidade}% | Vento ${vento} km/h`;

            return {
                hora,
                status: result.status,
                barClass: result.barClass,
                tooltip: `${hora} — ${result.status} (${resumo}) • ${result.motivos.join(', ')}`,
            };
        });
    }

    global.AgroClima = global.AgroClima || {};
    global.AgroClima.agronomy = {
        evaluateDAMS,
        evaluateWind,
        evaluateTemperature,
        evaluateHumidity,
        evaluateOverallSpraying,
        getSoilColor,
        getDefaultSprayTimeline,
        buildDailySprayTimeline,
    };
})(window);
