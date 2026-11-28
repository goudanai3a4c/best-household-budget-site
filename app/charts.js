'use strict';

/*
 * charts.js — Ledgerly's two canvas charts.
 *
 * One clear job: draw the spending donut and the six-month trend bars.
 * Deliberately minimal, in the Apple house style: hairline gridlines,
 * small grey labels, soft rounded bars, and a donut whose segments are
 * separated by thin gaps so each category reads as its own pill of colour.
 * Everything is drawn from plain arrays — no library, no network.
 */

const BudgetCharts = (() => {
  const GREY = '#8e8e93';
  const HAIRLINE = 'rgba(60, 60, 67, 0.10)';
  const INCOME_COLOR = '#34c759';
  const EXPENSE_COLOR = '#ff6482';

  // Prepare a canvas for crisp drawing on retina screens; returns the
  // 2d context scaled so callers can draw in CSS pixels.
  const prepare = (canvas) => {
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return null;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return { ctx, width, height };
  };

  const roundRectPath = (ctx, x, y, w, h, r) => {
    const radius = Math.min(r, w / 2, h);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.arcTo(x + w, y, x + w, y + radius, radius);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.arcTo(x, y, x + radius, y, radius);
    ctx.closePath();
  };

  /*
   * Donut of expense shares.
   * slices: [{ label, value, color }] — largest first looks best.
   * Draws the total in the middle, in the big-number style of the cards.
   */
  const drawDonut = (canvas, slices, centerText, centerSub) => {
    const prep = prepare(canvas);
    if (!prep) return;
    const { ctx, width, height } = prep;

    const total = slices.reduce((sum, s) => sum + s.value, 0);
    const cx = width / 2;
    const cy = height / 2;
    const outer = Math.min(width, height) / 2 - 6;
    const thickness = Math.max(20, outer * 0.30);
    const radius = outer - thickness / 2;

    if (total <= 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = HAIRLINE;
      ctx.lineWidth = thickness;
      ctx.stroke();
    } else {
      const gap = slices.length > 1 ? 0.035 : 0; // radians of breathing room
      let angle = -Math.PI / 2;
      slices.forEach((slice) => {
        const sweep = (slice.value / total) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, angle + gap / 2, angle + sweep - gap / 2);
        ctx.strokeStyle = slice.color;
        ctx.lineWidth = thickness;
        ctx.lineCap = 'butt';
        ctx.stroke();
        angle += sweep;
      });
    }

    // Centre label: the month's total spend, big and quiet.
    ctx.fillStyle = '#1d1d1f';
    ctx.font = '600 21px -apple-system, "SF Pro Display", Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(centerText, cx, cy - 9);
    ctx.fillStyle = GREY;
    ctx.font = '400 11px -apple-system, "SF Pro Text", Inter, sans-serif';
    ctx.fillText(centerSub, cx, cy + 13);
  };

  /*
   * Grouped bars for the last six months: income vs expenses.
   * points: [{ label, income, expenses }] oldest → newest.
   * Rounded bar tops, one faint baseline, small grey month labels.
   */
  const drawTrend = (canvas, points) => {
    const prep = prepare(canvas);
    if (!prep) return;
    const { ctx, width, height } = prep;

    const padTop = 14;
    const padBottom = 22;
    const chartH = height - padTop - padBottom;
    const max = Math.max(1, ...points.flatMap((p) => [p.income, p.expenses]));

    // Faint horizontal gridlines at 0 / 50% / 100%.
    ctx.strokeStyle = HAIRLINE;
    ctx.lineWidth = 1;
    [0, 0.5, 1].forEach((f) => {
      const y = padTop + chartH * (1 - f);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    });

    const groupW = width / points.length;
    const barW = Math.min(17, groupW * 0.26);
    const pairGap = 5;

    points.forEach((p, i) => {
      const centre = groupW * i + groupW / 2;
      const drawBar = (value, x, color) => {
        const h = Math.max(3, (value / max) * chartH);
        const y = padTop + chartH - h;
        roundRectPath(ctx, x, y, barW, h, Math.min(5, barW / 2));
        ctx.fillStyle = color;
        ctx.fill();
      };
      drawBar(p.income, centre - barW - pairGap / 2, INCOME_COLOR);
      drawBar(p.expenses, centre + pairGap / 2, EXPENSE_COLOR);

      // The newest month gets its figures written out — real numbers,
      // readable at a glance, in the same small grey as the axis labels.
      if (i === points.length - 1) {
        ctx.font = '600 10.5px -apple-system, "SF Pro Text", Inter, sans-serif';
        ctx.fillStyle = '#248a3d';
        const incomeTop = padTop + chartH - Math.max(3, (p.income / max) * chartH);
        ctx.fillText(`$${Math.round(p.income).toLocaleString('en-US')}`, centre - barW - pairGap / 2 + barW / 2, incomeTop - 13);
        ctx.fillStyle = '#d70015';
        const expenseTop = padTop + chartH - Math.max(3, (p.expenses / max) * chartH);
        ctx.fillText(`$${Math.round(p.expenses).toLocaleString('en-US')}`, centre + pairGap / 2 + barW / 2, expenseTop - 13);
      }

      ctx.fillStyle = GREY;
      ctx.font = '400 11px -apple-system, "SF Pro Text", Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(p.label, centre, padTop + chartH + 7);
    });
  };

  return { drawDonut, drawTrend };
})();
