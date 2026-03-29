const Chart = require("chart.js/auto");

let usageChart = null;
let pieChart = null;
let lastBarSnapshotKey = "";
let lastPieSnapshotKey = "";

const EMPTY_STATE_TEXT = "No tracked activity yet";
const CHART_COLORS = {
  bar: "rgba(59, 130, 246, 0.86)",
  barHover: "rgba(37, 99, 235, 0.96)",
  border: "rgba(255, 255, 255, 0.14)",
  grid: "rgba(148, 163, 184, 0.18)",
  ticks: "#94a3b8",
  tooltipBg: "rgba(15, 23, 42, 0.94)",
  tooltipText: "#e2e8f0",
  emptyState: "rgba(148, 163, 184, 0.8)",
  piePalette: [
    "#2563eb",
    "#f97316",
    "#14b8a6",
    "#8b5cf6",
    "#e11d48",
    "#f59e0b",
    "#10b981",
    "#6366f1",
    "#ec4899",
    "#06b6d4"
  ]
};

const emptyStatePlugin = {
  id: "usage-empty-state",
  afterDraw(chartInstance) {
    const dataset = chartInstance.data.datasets[0];
    const hasData = dataset && dataset.data.some((value) => value > 0);

    if (hasData) {
      return;
    }

    const { ctx, chartArea } = chartInstance;

    if (!chartArea) {
      return;
    }

    const centerX = (chartArea.left + chartArea.right) / 2;
    const centerY = (chartArea.top + chartArea.bottom) / 2;

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = CHART_COLORS.emptyState;
    ctx.font = "500 14px Segoe UI";
    ctx.fillText(EMPTY_STATE_TEXT, centerX, centerY);
    ctx.restore();
  }
};

Chart.register(emptyStatePlugin);

function getCanvas(id) {
  return document.getElementById(id);
}

function getSortedUsageEntries(usageData = {}) {
  return Object.entries(usageData)
    .filter(([, seconds]) => Number(seconds) > 0)
    .sort(([, leftSeconds], [, rightSeconds]) => rightSeconds - leftSeconds);
}

function buildChartData(usageData = {}) {
  const entries = getSortedUsageEntries(usageData);

  return {
    labels: entries.map(([appName]) => appName),
    values: entries.map(([, seconds]) => Number((seconds / 60).toFixed(1)))
  };
}

function getSnapshotKey(labels, values) {
  return JSON.stringify({ labels, values });
}

function getPieColors(length) {
  return Array.from({ length }, (_, index) => CHART_COLORS.piePalette[index % CHART_COLORS.piePalette.length]);
}

function createBarChartConfig(labels = [], values = []) {
  return {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Usage (minutes)",
          data: values,
          backgroundColor: CHART_COLORS.bar,
          hoverBackgroundColor: CHART_COLORS.barHover,
          borderColor: CHART_COLORS.border,
          borderWidth: 1,
          borderRadius: 12,
          borderSkipped: false,
          barThickness: 26,
          maxBarThickness: 36
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: {
        duration: 250,
        easing: "easeOutCubic"
      },
      interaction: {
        intersect: false,
        mode: "index"
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          backgroundColor: CHART_COLORS.tooltipBg,
          titleColor: CHART_COLORS.tooltipText,
          bodyColor: CHART_COLORS.tooltipText,
          displayColors: false,
          padding: 12,
          callbacks: {
            label(context) {
              return `${context.parsed.y.toFixed(1)} min`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: {
            display: false,
            drawBorder: false
          },
          ticks: {
            color: CHART_COLORS.ticks,
            maxRotation: 0,
            minRotation: 0
          }
        },
        y: {
          beginAtZero: true,
          grace: "10%",
          grid: {
            color: CHART_COLORS.grid,
            drawBorder: false
          },
          ticks: {
            color: CHART_COLORS.ticks,
            precision: 0,
            callback(value) {
              return `${value} min`;
            }
          }
        }
      }
    }
  };
}

function createPieChartConfig(labels = [], values = []) {
  return {
    type: "pie",
    data: {
      labels,
      datasets: [
        {
          label: "Usage distribution",
          data: values,
          backgroundColor: getPieColors(values.length),
          borderColor: "rgba(255, 255, 255, 0.92)",
          borderWidth: 2,
          hoverOffset: 8
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: {
        duration: 250,
        easing: "easeOutCubic"
      },
      plugins: {
        legend: {
          position: "bottom",
          labels: {
            color: CHART_COLORS.ticks,
            usePointStyle: true,
            padding: 16,
            boxWidth: 10,
            generateLabels(chart) {
              const baseLabels = Chart.defaults.plugins.legend.labels.generateLabels(chart);
              const dataset = chart.data.datasets[0];
              const valuesList = dataset ? dataset.data : [];
              const total = valuesList.reduce((sum, value) => sum + Number(value), 0);

              return baseLabels.map((label, index) => {
                const value = Number(valuesList[index] || 0);
                const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : "0.0";

                return {
                  ...label,
                  text: `${label.text} (${percentage}%)`
                };
              });
            }
          }
        },
        tooltip: {
          backgroundColor: CHART_COLORS.tooltipBg,
          titleColor: CHART_COLORS.tooltipText,
          bodyColor: CHART_COLORS.tooltipText,
          padding: 12,
          callbacks: {
            label(context) {
              const rawValue = Number(context.raw || 0);
              const dataset = context.dataset.data || [];
              const total = dataset.reduce((sum, value) => sum + Number(value), 0);
              const percentage = total > 0 ? ((rawValue / total) * 100).toFixed(1) : "0.0";
              return `${context.label}: ${rawValue.toFixed(1)} min (${percentage}%)`;
            }
          }
        }
      }
    }
  };
}

function initChart() {
  const canvas = getCanvas("usageChart");

  if (!canvas) {
    console.warn("Usage chart canvas not found.");
    return null;
  }

  if (usageChart) {
    usageChart.destroy();
  }

  usageChart = new Chart(canvas, createBarChartConfig());
  lastBarSnapshotKey = getSnapshotKey([], []);

  return usageChart;
}

function initPieChart() {
  const canvas = getCanvas("usagePieChart");

  if (!canvas) {
    console.warn("Usage pie chart canvas not found.");
    return null;
  }

  if (pieChart) {
    pieChart.destroy();
  }

  pieChart = new Chart(canvas, createPieChartConfig());
  lastPieSnapshotKey = getSnapshotKey([], []);

  return pieChart;
}

function updateChart(usageData = {}) {
  if (!usageChart) {
    initChart();
  }

  if (!usageChart) {
    return;
  }

  const { labels, values } = buildChartData(usageData);
  const nextSnapshotKey = getSnapshotKey(labels, values);

  if (nextSnapshotKey === lastBarSnapshotKey) {
    return;
  }

  usageChart.data.labels = labels;
  usageChart.data.datasets[0].data = values;
  usageChart.update();

  lastBarSnapshotKey = nextSnapshotKey;
}

function updatePieChart(usageData = {}) {
  const { labels, values } = buildChartData(usageData);
  const nextSnapshotKey = getSnapshotKey(labels, values);

  if (nextSnapshotKey === lastPieSnapshotKey && pieChart) {
    return;
  }

  if (pieChart) {
    pieChart.destroy();
    pieChart = null;
  }

  if (!getCanvas("usagePieChart")) {
    console.warn("Usage pie chart canvas not found.");
    return;
  }

  pieChart = new Chart(getCanvas("usagePieChart"), createPieChartConfig(labels, values));
  lastPieSnapshotKey = nextSnapshotKey;
}

module.exports = {
  initChart,
  initPieChart,
  updateChart,
  updatePieChart
};
