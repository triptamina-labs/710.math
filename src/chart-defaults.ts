import { Chart, registerables } from 'chart.js';

Chart.register(...registerables);

const TOOLTIP_BG = '#1e2027';
const TOOLTIP_TITLE = '#e4e5e7';
const TOOLTIP_BODY = '#8b8d94';
const TOOLTIP_BORDER = '#2a2d35';

Chart.defaults.plugins.tooltip.backgroundColor = TOOLTIP_BG;
Chart.defaults.plugins.tooltip.titleColor = TOOLTIP_TITLE;
Chart.defaults.plugins.tooltip.bodyColor = TOOLTIP_BODY;
Chart.defaults.plugins.tooltip.borderColor = TOOLTIP_BORDER;
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.padding = 10;
Chart.defaults.plugins.tooltip.cornerRadius = 6;
Chart.defaults.plugins.tooltip.displayColors = true;
Chart.defaults.plugins.tooltip.usePointStyle = true;
Chart.defaults.plugins.tooltip.boxWidth = 5;
Chart.defaults.plugins.tooltip.boxHeight =  5;
Chart.defaults.plugins.tooltip.callbacks = {
  ...Chart.defaults.plugins.tooltip.callbacks,
  labelColor(context: any) {
    const borderColor = context.dataset.borderColor;
    const color = Array.isArray(borderColor) ? borderColor[context.dataIndex] : borderColor;
    return {
      borderColor: color,
      backgroundColor: color,
      borderWidth: 0,
    };
  },
};

Chart.defaults.datasets.line.pointStyle = 'circle';
Chart.defaults.datasets.scatter.pointStyle = 'circle';
