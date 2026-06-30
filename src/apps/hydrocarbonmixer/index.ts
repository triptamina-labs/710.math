import { echarts } from '../../chart-defaults';
import * as chem from './chemistry';
import { mixerTemplate } from './template';

const TOOLTIP_STYLE = {
  backgroundColor: '#1e2027',
  borderColor: '#2a2d35',
  borderWidth: 1,
  textStyle: { color: '#e4e5e7', fontSize: 12 },
  extraCssText: 'border-radius: 6px; padding: 10px;',
} as const;

const EMERGENCY_SYMBOL = 'path://M12 2C12 2 14.5 8.5 22 12C14.5 15.5 12 22 12 22C12 22 9.5 15.5 2 12C9.5 8.5 12 2 12 2Z';

const PROPANE_COLOR = '#5b9bf5';
const ISOBUTANE_COLOR = '#f0a45d';

function blendColor(hex1: string, hex2: string, t: number): string {
  const parse = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const [r1, g1, b1] = parse(hex1);
  const [r2, g2, b2] = parse(hex2);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `rgb(${r}, ${g}, ${b})`;
}
const CHART_TICK = '#8b8d94';
const CHART_GRID = 'rgba(255, 255, 255, 0.06)';
const CHART_AXIS_BORDER = '#3f3f46';

export function mount(container: HTMLElement) {
  container.innerHTML = mixerTemplate;

  const chartDom = container.querySelector('#chart') as HTMLDivElement;
  let currentTab: 'vapor' | 'density' = 'vapor';
  let pUnit: 'bar' | 'psi' | 'kPa' | 'atm' = 'psi';
  let tUnit: 'C' | 'F' | 'K' = 'C';
  let threshCaution = 150;
  let threshDanger = 250;

  const chart = echarts.init(chartDom);

  chart.setOption({
    animation: true,
    animationDuration: 200,
    grid: { left: 55, right: 20, top: 20, bottom: 40 },
    legend: { show: false },
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: 'item',
      formatter(params: any) {
        const x = params.value?.[0];
        const y = params.value?.[1];
        if (x == null || y == null) return '';
        const xLabel = currentTab === 'vapor' ? `Temp: ${Number(x).toFixed(1)} ${tLabel()}` : `Temp: ${Number(x).toFixed(1)} ${tLabel()}`;
        const yLabel = currentTab === 'vapor' ? `Presión: ${Number(y).toFixed(2)} ${pUnit}` : `Densidad: ${Number(y).toFixed(4)} g/mL`;
        return `<div style="font-weight:600;margin-bottom:4px">${params.seriesName}</div>` +
          `<div>${xLabel}</div><div>${yLabel}</div>`;
      },
    },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: CHART_GRID } },
      axisLabel: { color: CHART_TICK },
      axisLine: { lineStyle: { color: CHART_AXIS_BORDER } },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: CHART_GRID } },
      axisLabel: { color: CHART_TICK },
      axisLine: { lineStyle: { color: CHART_AXIS_BORDER } },
    },
    series: [],
  });

  const gSlider = container.querySelector('#g-slider') as HTMLInputElement;
  const tSlider = container.querySelector('#tank-temp') as HTMLInputElement;

  function convertP(bar: number): number {
    switch (pUnit) {
      case 'bar': return bar;
      case 'psi': return bar * 14.5038;
      case 'kPa': return bar * 100;
      case 'atm': return bar / 1.01325;
    }
  }

  function convertT(celsius: number): number {
    switch (tUnit) {
      case 'C': return celsius;
      case 'F': return celsius * 9 / 5 + 32;
      case 'K': return celsius + 273.15;
    }
  }

  function tLabel() { return tUnit === 'C' ? '°C' : tUnit === 'F' ? '°F' : 'K'; }

  const hiddenSeries = new Set<string>();
  const legendPointsStack = container.querySelector('.legend-stack:last-child') as HTMLElement;
  let lastTab: 'vapor' | 'density' = 'vapor';

  function update() {
    const xProp = parseFloat(gSlider.value) / 100;
    const tempC = parseFloat(tSlider.value);
    const mixColor = blendColor(ISOBUTANE_COLOR, PROPANE_COLOR, xProp);
    const tabChanged = currentTab !== lastTab;
    lastTab = currentTab;
    
    container.querySelector('#g-slider-val')!.textContent = `${Math.round(xProp * 100)} %`;
    
    const pBar = xProp * chem.vaporPressureBar(chem.PROPANE_ANTOINE, tempC) + 
                  (1 - xProp) * chem.vaporPressureBar(chem.ISOBUTANE_ANTOINE, tempC);
    const dens = chem.mixLiquidDensity(xProp, tempC);
    const crit = chem.mixCritical(xProp);
    const critC = crit.Tc - 273.15;
    const propC = chem.PROPANE_CRIT.Tc - 273.15;
    const isobC = chem.ISOBUTANE_CRIT.Tc - 273.15;
    const sliderMax = Math.floor(Math.min(propC, isobC, critC));
    if (parseInt(tSlider.max) !== sliderMax) {
      tSlider.max = String(sliderMax);
      if (parseFloat(tSlider.value) > sliderMax) {
        tSlider.value = String(sliderMax);
      }
    }

    const pConverted = convertP(pBar);
    container.querySelector('#tank-psi')!.textContent = `${pConverted.toFixed(pUnit === 'psi' ? 1 : 2)} ${pUnit}`;
    container.querySelector('#tank-temp-val')!.textContent = `${convertT(tempC).toFixed(0)} ${tLabel()}`;
    
    const secondaryParts: string[] = [];
    if (pUnit !== 'bar') secondaryParts.push(`${pBar.toFixed(2)} bar`);
    if (pUnit !== 'psi') secondaryParts.push(`${(pBar * 14.5038).toFixed(1)} psi`);
    container.querySelector('#tank-secondary')!.textContent = secondaryParts[0] || '';

    container.querySelector('#mix-dens')!.textContent = dens ? `${dens.toFixed(4)} g/mL` : '—';
    container.querySelector('#crit-mix')!.textContent = `${convertT(critC).toFixed(1)} ${tLabel()} · ${convertP(crit.Pc).toFixed(1)} ${pUnit}`;

    const badge = container.querySelector('#safety-badge') as HTMLElement;
    const pPsi = pBar * 14.5038;
    if (pPsi < threshCaution) {
      badge.textContent = 'SEGURO'; badge.style.backgroundColor = 'rgba(52, 211, 153, 0.1)'; badge.style.color = '#34d399';
    } else if (pPsi < threshDanger) {
      badge.textContent = 'PRECAUCIÓN'; badge.style.backgroundColor = 'rgba(240, 164, 93, 0.1)'; badge.style.color = '#f0a45d';
    } else {
      badge.textContent = 'PELIGRO'; badge.style.backgroundColor = 'rgba(239, 68, 68, 0.1)'; badge.style.color = '#ef4444';
    }

    const toPairs = (arr: { x: number; y: number }[]): [number, number][] => arr.map(p => [p.x, p.y]);

    const isVisible = (name: string) => !hiddenSeries.has(name);

    if (currentTab === 'vapor') {
      legendPointsStack.style.display = '';
      const ts = chem.linspace(-50, 150, 150);
      const propCurve = ts.filter(t => t <= chem.PROPANE_CRIT.Tc - 273.15).map(t => ({ x: convertT(t), y: convertP(chem.vaporPressureBar(chem.PROPANE_ANTOINE, t)) }));
      const isobCurve = ts.filter(t => t <= chem.ISOBUTANE_CRIT.Tc - 273.15).map(t => ({ x: convertT(t), y: convertP(chem.vaporPressureBar(chem.ISOBUTANE_ANTOINE, t)) }));
      const mixCurve = ts.filter(t => t <= crit.Tc - 273.15).map(t => ({ x: convertT(t), y: convertP(xProp * chem.vaporPressureBar(chem.PROPANE_ANTOINE, t) + (1 - xProp) * chem.vaporPressureBar(chem.ISOBUTANE_ANTOINE, t)) }));

      chart.setOption({
        yAxis: { name: `Presión (${pUnit})`, nameTextStyle: { color: CHART_TICK } },
        xAxis: { name: `Temperatura (${tLabel()})`, nameTextStyle: { color: CHART_TICK } },
        series: [
          { name: 'Propano', type: 'line', data: isVisible('Propano') ? toPairs(propCurve) : [], smooth: 0.3, showSymbol: false, lineStyle: { color: PROPANE_COLOR, width: 2, type: 'dashed' }, itemStyle: { color: PROPANE_COLOR }, emphasis: { disabled: true } },
          { name: 'Isobutano', type: 'line', data: isVisible('Isobutano') ? toPairs(isobCurve) : [], smooth: 0.3, showSymbol: false, lineStyle: { color: ISOBUTANE_COLOR, width: 2, type: 'dashed' }, itemStyle: { color: ISOBUTANE_COLOR }, emphasis: { disabled: true } },
          { name: 'Pc Gases', type: 'scatter', data: isVisible('Pc Gases') ? [[convertT(chem.PROPANE_CRIT.Tc - 273.15), convertP(chem.PROPANE_CRIT.Pc)], [convertT(chem.ISOBUTANE_CRIT.Tc - 273.15), convertP(chem.ISOBUTANE_CRIT.Pc)]] : [], symbol: EMERGENCY_SYMBOL, symbolSize: 14, itemStyle: { color: CHART_TICK } },
          { name: 'Mezcla', type: 'line', data: isVisible('Mezcla') ? toPairs(mixCurve) : [], smooth: 0.3, showSymbol: false, lineStyle: { color: mixColor, width: 3 }, itemStyle: { color: mixColor }, emphasis: { disabled: true } },
          { name: 'Pc Mezcla', type: 'scatter', data: isVisible('Pc Mezcla') ? [[convertT(crit.Tc - 273.15), convertP(crit.Pc)]] : [], symbol: EMERGENCY_SYMBOL, symbolSize: 16, itemStyle: { color: mixColor }, animation: true },
          { name: 'Actual', type: 'scatter', data: isVisible('Actual') ? [[convertT(tempC), pConverted]] : [], symbol: 'circle', symbolSize: 12, itemStyle: { color: '#fff' }, z: 10, animation: false },
        ],
      }, tabChanged ? { replaceMerge: ['series'] } : undefined);
    } else {
      legendPointsStack.style.display = 'none';
      const ts = chem.linspace(-50, 100, 150);
      const propC = chem.PROPANE_CRIT.Tc - 273.15;
      const isobC = chem.ISOBUTANE_CRIT.Tc - 273.15;
      const propCurve = ts.filter(t => t <= propC).map(t => ({ x: convertT(t), y: chem.liquidDensity(chem.PROPANE_CRIT, t) })).filter(p => p.y != null) as { x: number; y: number }[];
      const isobCurve = ts.filter(t => t <= isobC).map(t => ({ x: convertT(t), y: chem.liquidDensity(chem.ISOBUTANE_CRIT, t) })).filter(p => p.y != null) as { x: number; y: number }[];
      const mixCurve = ts.filter(t => t <= critC).map(t => ({ x: convertT(t), y: chem.mixLiquidDensity(xProp, t) })).filter(p => p.y != null) as { x: number; y: number }[];

      chart.setOption({
        yAxis: { name: 'Densidad (g/mL)', nameTextStyle: { color: CHART_TICK } },
        xAxis: { name: `Temperatura (${tLabel()})`, nameTextStyle: { color: CHART_TICK } },
        series: [
          { name: 'Propano', type: 'line', data: isVisible('Propano') ? toPairs(propCurve) : [], smooth: 0.3, showSymbol: false, lineStyle: { color: PROPANE_COLOR, width: 2, type: 'dashed' }, itemStyle: { color: PROPANE_COLOR }, emphasis: { disabled: true } },
          { name: 'Isobutano', type: 'line', data: isVisible('Isobutano') ? toPairs(isobCurve) : [], smooth: 0.3, showSymbol: false, lineStyle: { color: ISOBUTANE_COLOR, width: 2, type: 'dashed' }, itemStyle: { color: ISOBUTANE_COLOR }, emphasis: { disabled: true } },
          { name: 'Mezcla', type: 'line', data: isVisible('Mezcla') ? toPairs(mixCurve) : [], smooth: 0.3, showSymbol: false, lineStyle: { color: mixColor, width: 3 }, itemStyle: { color: mixColor }, emphasis: { disabled: true } },
          { name: 'Actual', type: 'scatter', data: isVisible('Actual') ? [[convertT(tempC), dens || 0]] : [], symbol: 'circle', symbolSize: 12, itemStyle: { color: '#fff' }, z: 10, animation: false },
        ],
      }, tabChanged ? { replaceMerge: ['series'] } : undefined);
    }
  }

  gSlider.oninput = update;
  tSlider.oninput = update;

  // Legend toggle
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

  (container.querySelector('#btn-tab-vapor') as HTMLElement).onclick = (e) => {
    currentTab = 'vapor';
    (e.target as HTMLElement).classList.add('active');
    (container.querySelector('#btn-tab-density') as HTMLElement).classList.remove('active');
    update();
  };
  (container.querySelector('#btn-tab-density') as HTMLElement).onclick = (e) => {
    currentTab = 'density';
    (e.target as HTMLElement).classList.add('active');
    (container.querySelector('#btn-tab-vapor') as HTMLElement).classList.remove('active');
    update();
  };

  // --- Settings Modal Logic ---
  const btnSettings = container.querySelector('#btn-settings') as HTMLElement;
  const overlaySettings = container.querySelector('#settings-overlay') as HTMLElement;
  const btnSettingsClose = container.querySelector('#btn-settings-close') as HTMLElement;
  const unitPSelect = container.querySelector('#unit-pressure') as HTMLSelectElement;
  const unitTSelect = container.querySelector('#unit-temp') as HTMLSelectElement;
  const threshC = container.querySelector('#thresh-caution') as HTMLInputElement;
  const threshD = container.querySelector('#thresh-danger') as HTMLInputElement;

  btnSettings.onclick = () => overlaySettings.classList.remove('hidden');
  btnSettingsClose.onclick = () => overlaySettings.classList.add('hidden');
  overlaySettings.onclick = (e) => { if (e.target === overlaySettings) overlaySettings.classList.add('hidden'); };

  unitPSelect.onchange = () => { pUnit = unitPSelect.value as any; update(); };
  unitTSelect.onchange = () => { tUnit = unitTSelect.value as any; update(); };
  threshC.oninput = () => {
    threshCaution = parseInt(threshC.value);
    container.querySelector('#thresh-caution-val')!.textContent = `${threshCaution} psi`;
    update();
  };
  threshD.oninput = () => {
    threshDanger = parseInt(threshD.value);
    container.querySelector('#thresh-danger-val')!.textContent = `${threshDanger} psi`;
    update();
  };

  const ro = new ResizeObserver(() => chart.resize());
  ro.observe(chartDom);

  // --- Info Overlay & Carousel Logic ---
  const btnInfo = container.querySelector('#btn-info') as HTMLElement;
  const btnClose = container.querySelector('#btn-close') as HTMLElement;
  const overlayInfo = container.querySelector('#info-overlay')!;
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

  btnInfo.onclick = () => { goToSlide(0); overlayInfo.classList.remove('hidden'); };
  btnClose.onclick = () => overlayInfo.classList.add('hidden');
  btnPrev.onclick = () => goToSlide(currentSlide - 1);
  btnNext.onclick = () => goToSlide(currentSlide + 1);

  update();

  return () => { ro.disconnect(); chart.dispose(); };
}
