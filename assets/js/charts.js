/**
 * CensusPro — Shared Chart.js config (RTL + brand colors)
 * Provides: CPCharts.bar / doughnut / line / pyramid / heatmap
 */
const CPCharts = (() => {
    const chartLocale = () => (typeof I18n !== 'undefined' ? I18n.getDateLocale() : 'ar-SY');
    const locale = () => (typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar');
    const isRtl = () => (typeof I18n !== 'undefined' ? I18n.getDir() === 'rtl' : true);
    const tt = (key, fallback) => (typeof t === 'function' ? t(key, fallback) : fallback);

    const PALETTE = {
        navy: '#0d7a4e',
        navyLight: '#14a96a',
        blue: '#5ccf96',
        green: '#22c55e',
        teal: '#0d9488',
        orange: '#fd7e14',
        red: '#dc3545',
        purple: '#6f42c1',
        pink: '#d63384',
        gray: '#8395a7',
    };

    const SERIES = [
        PALETTE.navy, PALETTE.teal, PALETTE.orange, PALETTE.green,
        PALETTE.purple, PALETTE.pink, PALETTE.blue, PALETTE.red,
        PALETTE.navyLight, PALETTE.gray,
    ];

    function baseOptions(extra = {}) {
        const rtl = isRtl();
        return Object.assign({
            responsive: true,
            maintainAspectRatio: false,
            locale: locale(),
            plugins: {
                legend: {
                    rtl,
                    textDirection: rtl ? 'rtl' : 'ltr',
                    labels: { font: { family: 'Cairo' }, boxWidth: 14 },
                },
                tooltip: {
                    rtl,
                    textDirection: rtl ? 'rtl' : 'ltr',
                    titleFont: { family: 'Cairo' },
                    bodyFont: { family: 'Cairo' },
                },
            },
        }, extra);
    }

    function destroyExisting(canvas) {
        const existing = Chart.getChart(canvas);
        if (existing) existing.destroy();
    }

    function bar(canvas, labels, datasets, { horizontal = false, stacked = false, legend = true } = {}) {
        destroyExisting(canvas);
        return new Chart(canvas, {
            type: 'bar',
            data: {
                labels,
                datasets: datasets.map((ds, i) => Object.assign({
                    backgroundColor: ds.color || SERIES[i % SERIES.length],
                    borderRadius: 4,
                    maxBarThickness: 38,
                }, ds)),
            },
            options: baseOptions({
                indexAxis: horizontal ? 'y' : 'x',
                scales: {
                    x: { stacked, ticks: { font: { family: 'Cairo', size: 10 } } },
                    y: { stacked, ticks: { font: { family: 'Cairo', size: 10 } } },
                },
                plugins: {
                    legend: { display: legend, rtl: isRtl(), textDirection: isRtl() ? 'rtl' : 'ltr', labels: { font: { family: 'Cairo' } } },
                    tooltip: { rtl: isRtl(), textDirection: isRtl() ? 'rtl' : 'ltr' },
                },
            }),
        });
    }

    function doughnut(canvas, labels, data, { colors = null, type = 'doughnut' } = {}) {
        destroyExisting(canvas);
        return new Chart(canvas, {
            type,
            data: {
                labels,
                datasets: [{
                    data,
                    backgroundColor: colors || SERIES,
                    borderWidth: 2,
                    borderColor: '#fff',
                }],
            },
            options: baseOptions({
                cutout: type === 'doughnut' ? '62%' : 0,
                plugins: {
                    legend: { position: 'bottom', rtl: isRtl(), textDirection: isRtl() ? 'rtl' : 'ltr', labels: { font: { family: 'Cairo' }, boxWidth: 12 } },
                    tooltip: { rtl: isRtl(), textDirection: isRtl() ? 'rtl' : 'ltr' },
                },
            }),
        });
    }

    function line(canvas, labels, datasets) {
        destroyExisting(canvas);
        return new Chart(canvas, {
            type: 'line',
            data: {
                labels,
                datasets: datasets.map((ds, i) => Object.assign({
                    borderColor: ds.color || SERIES[i % SERIES.length],
                    backgroundColor: (ds.color || SERIES[i % SERIES.length]) + '22',
                    fill: true,
                    tension: 0.35,
                    pointRadius: 4,
                }, ds)),
            },
            options: baseOptions({
                scales: {
                    x: { ticks: { font: { family: 'Cairo' } } },
                    y: { beginAtZero: true, ticks: { font: { family: 'Cairo' } } },
                },
            }),
        });
    }

    /** Population pyramid: horizontal stacked bars — males negative left, females right */
    function pyramid(canvas, labels, maleData, femaleData) {
        destroyExisting(canvas);
        const reversedLabels = [...labels].reverse();
        const males = [...maleData].reverse().map((v) => -v);
        const females = [...femaleData].reverse();

        return new Chart(canvas, {
            type: 'bar',
            data: {
                labels: reversedLabels,
                datasets: [
                    { label: tt('dashboard.chartLabel.male', 'Male'), data: males, backgroundColor: PALETTE.navy, borderRadius: 3 },
                    { label: tt('dashboard.chartLabel.female', 'Female'), data: females, backgroundColor: PALETTE.pink, borderRadius: 3 },
                ],
            },
            options: baseOptions({
                indexAxis: 'y',
                scales: {
                    x: {
                        stacked: true,
                        ticks: {
                            font: { family: 'Cairo', size: 10 },
                            callback: (value) => Math.abs(value),
                        },
                    },
                    y: { stacked: true, ticks: { font: { family: 'Cairo', size: 10 } } },
                },
                plugins: {
                    legend: { rtl: isRtl(), textDirection: isRtl() ? 'rtl' : 'ltr', labels: { font: { family: 'Cairo' } } },
                    tooltip: {
                        rtl: isRtl(),
                        textDirection: isRtl() ? 'rtl' : 'ltr',
                        callbacks: {
                            label: (ctx) => `${ctx.dataset.label}: ${Math.abs(ctx.raw).toLocaleString(chartLocale())}`,
                        },
                    },
                },
            }),
        });
    }

    /** CSS heatmap for provinces by population density */
    function heatmapPalette() {
        const root = getComputedStyle(document.documentElement);
        const pick = (name, fallback) => root.getPropertyValue(name).trim() || fallback;

        return {
            low: pick('--heatmap-low', '#e8f7f0'),
            high: pick('--heatmap-high', '#0d7a4e'),
            textLow: pick('--heatmap-text-low', '#0d7a4e'),
            textHigh: pick('--heatmap-text-high', '#ffffff'),
        };
    }

    function mixHeatColor(from, to, ratio) {
        const parse = (color) => {
            const hex = color.startsWith('#') ? color : '#e8f7f0';
            return hex.match(/\w\w/g).map((h) => parseInt(h, 16));
        };

        const f = parse(from);
        const t = parse(to);
        const mixed = f.map((v, i) => Math.round(v + (t[i] - v) * ratio));
        return `rgb(${mixed[0]}, ${mixed[1]}, ${mixed[2]})`;
    }

    function heatmap(container, items, { onSelect = null, metric = 'density' } = {}) {
        const max = Math.max(...items.map((i) => Number(i[metric]) || 0), 1);
        const palette = heatmapPalette();

        container.innerHTML = '';
        items.forEach((item) => {
            const density = Number(item[metric]) || 0;
            const intensity = Math.sqrt(density / max);
            const tile = document.createElement('div');
            tile.className = 'heatmap-tile';
            tile.style.background = mixHeatColor(palette.low, palette.high, intensity);
            tile.style.color = intensity > 0.45 ? palette.textHigh : palette.textLow;
            tile.title = `${item.name} — ${item.citizens.toLocaleString(chartLocale())} ${tt('dashboard.chartLabel.person', 'people')}`;
            tile.innerHTML = `
                <div class="tile-name">${item.name}</div>
                <div>
                    <div class="tile-value">${item.citizens.toLocaleString(chartLocale())}</div>
                    <div class="tile-density">${item.density} ${tt('dashboard.chartLabel.personPerKm2', 'people/km²')}</div>
                </div>`;
            if (onSelect) tile.addEventListener('click', () => onSelect(item));
            container.appendChild(tile);
        });
    }

    return { PALETTE, SERIES, bar, doughnut, line, pyramid, heatmap };
})();
