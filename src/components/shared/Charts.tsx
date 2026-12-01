import React, { useEffect, useState } from 'react';
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  ChartData,
  ChartOptions
} from 'chart.js';
import { Doughnut, Bar } from 'react-chartjs-2';

// Enregistrer les composants Chart.js requis
ChartJS.register(
  ArcElement,
  Tooltip,
  Legend,
  CategoryScale,
  LinearScale,
  BarElement,
  Title
);

function readChartThemeColors() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { text: '#171a14', muted: '#4c5547', grid: 'rgba(23, 26, 20, 0.08)' };
  }
  const styles = getComputedStyle(document.documentElement);
  const text = styles.getPropertyValue('--app-text').trim() || '#171a14';
  const muted = styles.getPropertyValue('--app-text-muted').trim() || '#4c5547';
  const isDark = document.documentElement.classList.contains('dark');
  const grid = isDark ? 'rgba(244, 243, 248, 0.10)' : 'rgba(23, 26, 20, 0.09)';
  return { text, muted, grid };
}

function useChartThemeColors() {
  const [colors, setColors] = useState(readChartThemeColors);

  useEffect(() => {
    setColors(readChartThemeColors());
    const observer = new MutationObserver(() => {
      setColors(readChartThemeColors());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return colors;
}

interface DoughnutChartProps {
  data: ChartData<'doughnut'>;
  title?: string;
}

export function DoughnutChart({ data, title }: DoughnutChartProps) {
  const { text, muted } = useChartThemeColors();
  const options: ChartOptions<'doughnut'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'bottom' as const,
        labels: {
          color: muted,
          font: {
            family: 'Roboto',
            size: 12
          },
          padding: 12
        }
      },
      title: {
        display: !!title,
        text: title || '',
        color: text,
        font: {
          family: 'Oswald',
          size: 14,
          weight: 'bold'
        },
        padding: { bottom: 10 }
      }
    }
  };

  return (
    <div className="w-full h-64 relative flex items-center justify-center">
      <Doughnut data={data} options={options} />
    </div>
  );
}

interface BarChartProps {
  data: ChartData<'bar'>;
  title?: string;
  horizontal?: boolean;
}

export function BarChart({ data, title, horizontal = false }: BarChartProps) {
  const { text, muted, grid } = useChartThemeColors();
  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: horizontal ? ('y' as const) : ('x' as const),
    scales: {
      x: {
        grid: {
          color: grid
        },
        ticks: {
          color: muted,
          font: { family: 'Roboto', size: 11 }
        }
      },
      y: {
        grid: {
          color: grid
        },
        ticks: {
          color: muted,
          font: { family: 'Roboto', size: 11 }
        }
      }
    },
    plugins: {
      legend: {
        display: false
      },
      title: {
        display: !!title,
        text: title || '',
        color: text,
        font: {
          family: 'Oswald',
          size: 14,
          weight: 'bold'
        },
        padding: { bottom: 10 }
      }
    }
  };

  return (
    <div className="w-full h-64 relative">
      <Bar data={data} options={options} />
    </div>
  );
}
