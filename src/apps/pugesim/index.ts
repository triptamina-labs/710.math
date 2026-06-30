import { echarts } from '../../chart-defaults';
import { pugesimTemplate } from './template';

const TOOLTIP_STYLE = {
  backgroundColor: '#1e2027',
  borderColor: '#2a2d35',
  borderWidth: 1,
  textStyle: { color: '#e4e5e7', fontSize: 12 },
  extraCssText: 'border-radius: 6px; padding: 10px;',
} as const;

const PROPANO_COLOR = '#5b9bf5';
const BUTANO_COLOR = '#f0a45d';
const DANGER_COLOR = 'rgba(239, 68, 68, 0.07)';
const SAFE_COLOR = 'rgba(52, 211, 153, 0.08)';
const IDEAL_COLOR = 'rgba(52, 211, 153, 0.18)';
const GRID_COLOR = 'rgba(255, 255, 255, 0.06)';
const TICK_COLOR = '#8b8d94';

export function mount(container: HTMLElement) {
  container.innerHTML = pugesimTemplate;

  const sliderIds = ['temp_c', 'vacio_mbar', 'L_mm', 'C_0_pct'] as const;
  type SliderId = (typeof sliderIds)[number];

  const units: Record<SliderId, string> = {
    temp_c: ' °C',
    vacio_mbar: ' mbar',
    L_mm: ' mm',
    C_0_pct: ' %',
  };

  const chartDom = container.querySelector('#chart') as HTMLDivElement;
  const chart = echarts.init(chartDom);

  chart.setOption({
    animation: true,
    animationDuration: 150,
    grid: { left: 60, right: 20, top: 20, bottom: 40 },
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: 'axis',
      axisPointer: { type: 'cross', lineStyle: { color: 'rgba(255,255,255,0.1)' } },
      formatter(params: any) {
        const h = params[0]?.value?.[0] ?? 0;
        const hrs = Math.floor(h);
        const min = Math.round((h - hrs) * 60);
        let html = `<div style="font-weight:600;margin-bottom:4px">${hrs}h ${min}m</div>`;
        for (const p of params) {
          const val = p.value?.[1];
          if (val == null) continue;
          html += `<div style="display:flex;align-items:center;gap:6px;margin:2px 0">`;
          html += `<span style="width:8px;height:8px;border-radius:50%;background:${p.color};display:inline-block"></span>`;
          html += `<span>${p.seriesName}: ${val.toFixed(1)} ppm</span></div>`;
        }
        return html;
      },
    },
    xAxis: {
      type: 'value',
      name: 'Tiempo (h)',
      nameTextStyle: { color: TICK_COLOR, fontSize: 11 },
      min: 0,
      splitLine: { lineStyle: { color: GRID_COLOR } },
      axisLabel: { color: TICK_COLOR, fontSize: 10 },
    },
    yAxis: {
      type: 'log',
      name: 'Concentración (ppm)',
      nameTextStyle: { color: TICK_COLOR, fontSize: 11 },
      min: 1,
      logBase: 10,
      splitLine: { lineStyle: { color: GRID_COLOR } },
      axisLabel: {
        color: TICK_COLOR,
        fontSize: 10,
        formatter(val: number) {
          if ([1, 10, 100, 500, 1000, 10000, 100000].includes(val)) return val.toLocaleString();
          return '';
        },
      },
    },
    series: [
      {
        name: 'Propano',
        type: 'line',
        data: [],
        smooth: 0.3,
        showSymbol: false,
        lineStyle: { color: PROPANO_COLOR, width: 2 },
        itemStyle: { color: PROPANO_COLOR },
        emphasis: { disabled: true },
      },
      {
        name: 'Isobutano',
        type: 'line',
        data: [],
        smooth: 0.3,
        showSymbol: false,
        lineStyle: { color: BUTANO_COLOR, width: 2 },
        itemStyle: { color: BUTANO_COLOR },
        emphasis: { disabled: true },
      },
    ],
  });

  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

  function findCrossing(times: number[], ppm: number[], threshold: number): number | null {
    for (let i = 1; i < ppm.length; i++) {
      if (ppm[i - 1] >= threshold && ppm[i] < threshold) {
        const logPrev = Math.log10(ppm[i - 1]);
        const logCurr = Math.log10(ppm[i]);
        const logThr = Math.log10(threshold);
        const frac = (logPrev - logThr) / (logPrev - logCurr);
        return times[i - 1] + frac * (times[i] - times[i - 1]);
      }
    }
    return null;
  }

  let requestId = 0;
  function update() {
    requestId++;
    const get = (id: string) => parseFloat((container.querySelector('#' + id) as HTMLInputElement).value);
    const msg = {
      id: requestId,
      input: {
        temp_c: get('temp_c'),
        vacio_mbar: get('vacio_mbar'),
        L_mm: get('L_mm'),
        log_D_base: get('log_D_base'),
        alpha: get('alpha'),
        C_0_pct: get('C_0_pct'),
      }
    };
    worker.postMessage(msg);
  }

  worker.onmessage = (e) => {
    const { id, results } = e.data;
    if (id !== requestId) return;

    const [propano, butano] = results;
    const toPairs = (t: number[], v: number[]): [number, number][] => t.map((x, i) => [x, v[i]]);

    const tProp = findCrossing(propano.tiempos_h, propano.ppm_promedio, 500);
    const tBut = findCrossing(butano.tiempos_h, butano.ppm_promedio, 500);

    const xMaxInitial = Math.max(24, (tProp ?? 0) * 1.5, (tBut ?? 0) * 1.5);
    const xMax = Math.ceil(xMaxInitial / 6) * 6;

    // Build markArea (danger/safe/ideal zones), markLines (equilibrium), markPoints (crossings)
    const markArea = {
      silent: true,
      data: [
        [{ yAxis: 500, itemStyle: { color: DANGER_COLOR } }, { yAxis: 'max' }],
        [{ yAxis: 200, itemStyle: { color: IDEAL_COLOR } }, { yAxis: 500 }],
        [{ yAxis: 'min', itemStyle: { color: SAFE_COLOR } }, { yAxis: 200 }],
      ] as any[],
    };

    const markLine = {
      silent: true,
      symbol: 'none',
      lineStyle: { type: 'dashed', width: 1 },
      label: { position: 'end', fontSize: 9, fontWeight: 'bold' },
      data: [
        { yAxis: propano.c_eq_ppm, lineStyle: { color: PROPANO_COLOR }, label: { color: PROPANO_COLOR, formatter: `${propano.c_eq_ppm.toFixed(0)} ppm` } },
        { yAxis: butano.c_eq_ppm, lineStyle: { color: BUTANO_COLOR }, label: { color: BUTANO_COLOR, formatter: `${butano.c_eq_ppm.toFixed(0)} ppm` } },
      ] as any[],
    };

    const crossingData: any[] = [];
    if (tProp !== null) {
      crossingData.push({
        coord: [tProp, 500],
        symbol: 'circle',
        symbolSize: 10,
        itemStyle: { color: PROPANO_COLOR, borderColor: '#fff', borderWidth: 1.5 },
        label: { show: true, position: 'left', formatter: `${tProp.toFixed(1)} h`, fontSize: 10, fontWeight: 'bold', color: '#fff' },
      });
    }
    if (tBut !== null) {
      crossingData.push({
        coord: [tBut, 500],
        symbol: 'circle',
        symbolSize: 10,
        itemStyle: { color: BUTANO_COLOR, borderColor: '#fff', borderWidth: 1.5 },
        label: { show: true, position: 'left', formatter: `${tBut.toFixed(1)} h`, fontSize: 10, fontWeight: 'bold', color: '#fff' },
      });
    }

    // Vertical markLines at crossing points
    const verticalLines: any[] = [];
    if (tProp !== null) {
      verticalLines.push({ xAxis: tProp, lineStyle: { color: PROPANO_COLOR, type: 'dashed', width: 1 } });
    }
    if (tBut !== null) {
      verticalLines.push({ xAxis: tBut, lineStyle: { color: BUTANO_COLOR, type: 'dashed', width: 1 } });
    }

    chart.setOption({
      xAxis: { max: xMax },
      series: [
        {
          data: toPairs(propano.tiempos_h, propano.ppm_promedio),
          markArea,
          markLine: { ...markLine, data: [...markLine.data, ...verticalLines] },
        },
        {
          data: toPairs(butano.tiempos_h, butano.ppm_promedio),
          markPoint: { data: crossingData },
        },
      ],
    });

    container.querySelector('#eq_propano')!.textContent = `Eq: ${propano.c_eq_ppm.toFixed(1)} ppm`;
    container.querySelector('#eq_butano')!.textContent = `Eq: ${butano.c_eq_ppm.toFixed(1)} ppm`;
    
    const crossProp = container.querySelector('#cross_propano') as HTMLElement;
    const crossBut = container.querySelector('#cross_butano') as HTMLElement;
    
    if (tProp !== null) {
      crossProp.textContent = `500 ppm @ ${tProp.toFixed(1)} h`;
      crossProp.style.color = '#34d399';
    } else {
      crossProp.textContent = '> 500 ppm';
      crossProp.style.color = '#ef4444';
    }

    if (tBut !== null) {
      crossBut.textContent = `500 ppm @ ${tBut.toFixed(1)} h`;
      crossBut.style.color = '#34d399';
    } else {
      crossBut.textContent = '> 500 ppm';
      crossBut.style.color = '#ef4444';
    }
  };

  let debounceTimer: any = null;
  sliderIds.forEach(id => {
    const slider = container.querySelector('#' + id) as HTMLInputElement;
    const valueSpan = container.querySelector('#' + id + '_val')!;
    slider.oninput = () => {
      const v = parseFloat(slider.value);
      valueSpan.textContent = (id === 'vacio_mbar' && v < 1 ? v.toFixed(1) : Math.round(v)) + units[id];
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(update, 80);
    };
  });

  const ro = new ResizeObserver(() => chart.resize());
  ro.observe(chartDom);

  update();

  // --- Info Overlay & Carousel Logic ---
  const btnInfo = container.querySelector('#btn-info') as HTMLElement;
  const btnClose = container.querySelector('#btn-close') as HTMLElement;
  const overlay = container.querySelector('#info-overlay')!;
  
  const slides = container.querySelectorAll<HTMLElement>('[data-slide]');
  const dotsContainer = container.querySelector('#dots')!;
  const pageIndicator = container.querySelector('#page-indicator')!;
  const btnPrev = container.querySelector('#btn-prev') as HTMLButtonElement;
  const btnNext = container.querySelector('#btn-next') as HTMLButtonElement;
  
  let currentSlide = 0;
  const totalSlides = slides.length;

  for (let i = 0; i < totalSlides; i++) {
    const dot = document.createElement('span');
    if (i === 0) dot.className = 'active';
    dot.onclick = () => goToSlide(i);
    dotsContainer.appendChild(dot);
  }
  const dots = dotsContainer.querySelectorAll('span');

  function goToSlide(idx: number) {
    currentSlide = (idx + totalSlides) % totalSlides;
    slides.forEach((s, i) => s.classList.toggle('active', i === currentSlide));
    dots.forEach((d, i) => d.classList.toggle('active', i === currentSlide));
    pageIndicator.textContent = `${currentSlide + 1} / ${totalSlides}`;
    btnPrev.disabled = currentSlide === 0;
    btnNext.disabled = currentSlide === totalSlides - 1;
  }

  btnInfo.onclick = () => { goToSlide(0); overlay.classList.remove('hidden'); };
  btnClose.onclick = () => overlay.classList.add('hidden');
  btnPrev.onclick = () => goToSlide(currentSlide - 1);
  btnNext.onclick = () => goToSlide(currentSlide + 1);

  return () => {
    ro.disconnect();
    chart.dispose();
    worker.terminate();
  };
}
