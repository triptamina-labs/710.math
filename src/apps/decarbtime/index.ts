import { echarts } from '../../chart-defaults';
import { runDecarb } from './engine';
import { decarbTemplate } from './template';

const TOOLTIP_STYLE = {
  backgroundColor: '#1e2027',
  borderColor: '#2a2d35',
  borderWidth: 1,
  textStyle: { color: '#e4e5e7', fontSize: 12 },
  extraCssText: 'border-radius: 6px; padding: 10px;',
} as const;

const COLORS = {
  THCA: '#2ecc71',
  THC: '#27ae60',
  CBN: '#e74c3c',
  CBDA: '#3498db',
  CBD: '#2980b9',
  CBD_DEG: '#8e44ad',
};

const GRID_COLOR = 'rgba(255, 255, 255, 0.06)';
const TICK_COLOR = '#8b8d94';

export function mount(container: HTMLElement) {
  container.innerHTML = decarbTemplate;

  const sliderIds = ['temp_c', 'P_atm', 'O2_percent', 'ratio_THC'] as const;
  type SliderId = (typeof sliderIds)[number];

  const units: Record<SliderId, string> = {
    temp_c: ' °C',
    P_atm: ' atm',
    O2_percent: ' %',
    ratio_THC: ' %',
  };

  const chartDom = container.querySelector('#chart') as HTMLDivElement;
  const chart = echarts.init(chartDom);

  const DASHED = [6, 4] as const;
  const DOTTED = [2, 4] as const;

  const lineTypes: Record<string, 'solid' | 'dashed' | 'dotted'> = {
    'THCA': 'dashed',
    'THC': 'solid',
    'CBN': 'dotted',
    'CBDA': 'dashed',
    'CBD': 'solid',
    'CBD deg.': 'dotted',
  };

  const baseSeries = (name: string, color: string, width: number, dash?: readonly number[]) => ({
    name,
    type: 'line' as const,
    data: [] as [number, number][],
    smooth: 0.3,
    showSymbol: false,
    lineStyle: {
      color,
      width,
      type: dash ? ('dashed' as const) : ('solid' as const),
      dashOffset: dash ? undefined : undefined,
    },
    itemStyle: { color },
    emphasis: { disabled: true },
  });

  chart.setOption({
    animation: true,
    animationDuration: 150,
    grid: { left: 50, right: 20, top: 20, bottom: 40 },
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: 'axis',
      axisPointer: { type: 'none' },
      formatter(params: any) {
        const m = params[0]?.value?.[0] ?? 0;
        let html = `<div style="font-weight:600;margin-bottom:4px">${Math.round(m)} min</div>`;
        for (const p of params) {
          const val = p.value?.[1];
          if (val == null) continue;
          const lt = lineTypes[p.seriesName] || 'solid';
          const borderStyle = lt === 'solid' ? 'solid' : 'dashed';
          html += `<div style="display:flex;align-items:center;gap:6px;margin:2px 0">`;
          html += `<span style="width:16px;height:0;border-bottom:2px ${borderStyle} ${p.color};display:inline-block"></span>`;
          html += `<span>${p.seriesName}: ${val.toFixed(1)} %</span></div>`;
        }
        return html;
      },
    },
    xAxis: {
      type: 'value',
      name: 'Tiempo (minutos)',
      nameTextStyle: { color: TICK_COLOR, fontSize: 11 },
      min: 0,
      max: 150,
      splitLine: { lineStyle: { color: GRID_COLOR } },
      axisLabel: { color: TICK_COLOR, fontSize: 10 },
    },
    yAxis: {
      type: 'value',
      name: 'Concentración relativa (%)',
      nameTextStyle: { color: TICK_COLOR, fontSize: 11 },
      min: 0,
      max: 100,
      splitLine: { lineStyle: { color: GRID_COLOR } },
      axisLabel: { color: TICK_COLOR, fontSize: 10 },
    },
    series: [
      { ...baseSeries('THCA', COLORS.THCA, 2, DASHED) },
      { ...baseSeries('THC', COLORS.THC, 3) },
      { ...baseSeries('CBN', COLORS.CBN, 2, DOTTED) },
      { ...baseSeries('CBDA', COLORS.CBDA, 2, DASHED) },
      { ...baseSeries('CBD', COLORS.CBD, 3) },
      { ...baseSeries('CBD deg.', COLORS.CBD_DEG, 2, DOTTED) },
    ],
  });

  function formatValue(id: SliderId, val: number): string {
    if (id === 'ratio_THC') {
      const thc = Math.round(val);
      const cbd = 100 - thc;
      return `${thc} % THC · ${cbd} % CBD`;
    }
    const str = id === 'P_atm' ? val.toFixed(1) : (Number.isInteger(val) ? val.toString() : val.toFixed(1));
    return str + units[id];
  }

  function readInputs() {
    const get = (id: string) => parseFloat((container.querySelector('#' + id) as HTMLInputElement).value);
    return {
      T_celsius: get('temp_c'),
      P_atm: get('P_atm'),
      O2_percent: get('O2_percent'),
      ratio_THC_percent: get('ratio_THC'),
    };
  }

  function update() {
    const input = readInputs();
    const result = runDecarb(input);
    const ratioTHC = input.ratio_THC_percent;

    const toPairs = (t: number[], y: number[]): [number, number][] => t.map((x, i) => [x, y[i]]);

    const showTHC = ratioTHC > 1;
    const showCBD = ratioTHC < 99;

    const seriesNames = ['THCA', 'THC', 'CBN', 'CBDA', 'CBD', 'CBD deg.'];
    const seriesData = [
      toPairs(result.t_min, result.THCA),
      toPairs(result.t_min, result.THC),
      toPairs(result.t_min, result.CBN),
      toPairs(result.t_min, result.CBDA),
      toPairs(result.t_min, result.CBD),
      toPairs(result.t_min, result.CBD_DEG),
    ];
    const ratioVisible = [showTHC, showTHC, showTHC, showCBD, showCBD, showCBD];

    const seriesUpdate: any[] = seriesNames.map((name, i) => ({
      data: (ratioVisible[i] && !hiddenSeries.has(name)) ? seriesData[i] : [],
    }));

    // Add markPoint for max THC/CBD
    if (result.maxTHC && showTHC && !hiddenSeries.has('THC')) {
      seriesUpdate[1].markPoint = {
        animation: false,
        data: [{ coord: [result.maxTHC.t_min, result.maxTHC.value], symbol: 'circle', symbolSize: 12, itemStyle: { color: COLORS.THC, borderColor: '#18181b', borderWidth: 2 } }],
        label: { show: false },
      };
    } else {
      seriesUpdate[1].markPoint = { data: [] };
    }

    if (result.maxCBD && showCBD && !hiddenSeries.has('CBD')) {
      seriesUpdate[4].markPoint = {
        animation: false,
        data: [{ coord: [result.maxCBD.t_min, result.maxCBD.value], symbol: 'circle', symbolSize: 12, itemStyle: { color: COLORS.CBD, borderColor: '#18181b', borderWidth: 2 } }],
        label: { show: false },
      };
    } else {
      seriesUpdate[4].markPoint = { data: [] };
    }

    chart.setOption({ series: seriesUpdate });

    const maxThcValue = container.querySelector('#max-thc-value')!;
    const maxCbdValue = container.querySelector('#max-cbd-value')!;
    const maxThcLabel = container.querySelector('#max-thc-label') as HTMLElement;
    const maxCbdLabel = container.querySelector('#max-cbd-label') as HTMLElement;

    if (result.maxTHC && showTHC && !hiddenSeries.has('THC')) {
      maxThcValue.textContent = `${result.maxTHC.t_min.toFixed(0)} min → ${result.maxTHC.value.toFixed(1)} %`;
      maxThcLabel.style.display = 'flex';
    } else {
      maxThcLabel.style.display = 'none';
    }

    if (result.maxCBD && showCBD && !hiddenSeries.has('CBD')) {
      maxCbdValue.textContent = `${result.maxCBD.t_min.toFixed(0)} min → ${result.maxCBD.value.toFixed(1)} %`;
      maxCbdLabel.style.display = 'flex';
    } else {
      maxCbdLabel.style.display = 'none';
    }
  }

  let debounceTimer: any = null;
  sliderIds.forEach(id => {
    const slider = container.querySelector('#' + id) as HTMLInputElement;
    const valueSpan = container.querySelector('#' + id + '_val')!;
    slider.oninput = () => {
      valueSpan.textContent = formatValue(id, parseFloat(slider.value));
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(update, 50);
    };
  });

  const ro = new ResizeObserver(() => chart.resize());
  ro.observe(chartDom);

  // Legend toggle
  const hiddenSeries = new Set<string>();
  container.querySelectorAll<HTMLElement>('.legend-toggle').forEach(el => {
    el.onclick = () => {
      const name = el.dataset.series!;
      if (hiddenSeries.has(name)) {
        hiddenSeries.delete(name);
        el.classList.remove('off');
      } else {
        hiddenSeries.add(name);
        el.classList.add('off');
      }
      update();
    };
  });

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
  };
}
