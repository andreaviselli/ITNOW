/* Each panel uses the same reference-month convention as the download. */
(() => {
  const shortMonth = new Intl.DateTimeFormat("en-GB", {month: "short", year: "numeric", timeZone: "UTC"});
  const longMonth = new Intl.DateTimeFormat("en-GB", {month: "long", year: "numeric", timeZone: "UTC"});
  const date = value => new Date(value.slice(0, 10) + "T00:00:00Z");
  const signed = n => n == null ? "n.a." : (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(4);

  function ranges(root, dates, draw) {
    const buttons = root.querySelectorAll("[data-years]");
    const end = dates.length - 1;
    function select(years) {
      const start = years ? Math.max(0, dates.length - 12 * years) : 0;
      buttons.forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.years === years)));
      root.querySelector(".itnow-period").textContent =
        shortMonth.format(date(dates[start])) + " – " + shortMonth.format(date(dates[end]));
      draw(start, end);
    }
    buttons.forEach(b => b.addEventListener("click", () => select(+b.dataset.years)));
    select(0);
  }

  function historical(root, figure) {
    const plot = root.querySelector(".itnow-plot");
    const {data, layout} = figure;
    const dates = data[2].x;
    const style = getComputedStyle(root);
    const color = key => style.getPropertyValue("--" + key).trim();
    const annotation = layout.annotations[0];
    const label = annotation.text;
    const endDate = layout.xaxis.range[1];
    let lastSize;
    function appearance() {
      const narrow = plot.clientWidth < 550;
      lastSize = narrow;
      layout.font.color = color("ink");
      layout.yaxis.gridcolor = color("grid");
      layout.hoverlabel = {bgcolor: color("surface"), bordercolor: color("grid"), font: {color: color("ink")}};
      layout.shapes.forEach(s => {s.line.color = color("subtle");});
      annotation.font.color = color("subtle");
      annotation.text = narrow ? label.replace(" (reference", "<br>(reference") : label;
      annotation.align = "right";
      layout.height = narrow ? 460 : 490;
      layout.margin = narrow ? {l: 52, r: 12, t: 53, b: 130} : {l: 66, r: 18, t: 38, b: 90};
      layout.legend.orientation = narrow ? "v" : "h";
      layout.legend.y = narrow ? -0.25 : -0.19;
      layout.xaxis.nticks = narrow ? 5 : 10;
      data[0].fillcolor = data[1].fillcolor = color("band");
      data[2].line.color = color("orange");
      data[3].marker.color = color("blue");
      data[3].marker.line.color = color("surface");
    }
    const config = {responsive: true, displaylogo: false};
    appearance();
    // Reset the vertical scale for the selected years, including the full band.
    ranges(root, dates, start => {
      const minDate = dates[start];
      const values = data.flatMap(trace => trace.y.filter((v, i) =>
        Number.isFinite(v) && trace.x[i] >= minDate));
      const lo = Math.min(...values), hi = Math.max(...values);
      const pad = (hi - lo) * 0.08 || 0.1;
      layout.xaxis.range = [minDate, endDate];
      layout.yaxis.range = [lo - pad, hi + pad];
      layout.xaxis.autorange = layout.yaxis.autorange = false;
      Plotly.react(plot, data, layout, config);
    });
    function updateStyle() {
      appearance();
      Plotly.react(plot, data, layout, config);
    }
    new ResizeObserver(() => {
      if (lastSize !== (plot.clientWidth < 550)) updateStyle();
    }).observe(plot);
    new MutationObserver(updateStyle).observe(document.body, {attributes: true, attributeFilter: ["theme"]});
  }

  function contributions(root, series) {
    const {dates, nowcast} = series;
    const slider = root.querySelector("input");
    const [prev, next] = root.querySelectorAll("[data-step]");
    const panels = Array.from(root.querySelectorAll(".itnow-term"), box => ({
      values: series[box.dataset.key], name: box.querySelector("span").textContent,
      svg: box.querySelector("svg"), output: box.querySelector("output")
    }));
    let selected = dates.length - 1;
    const left = 44, right = 18, top = 12, bottom = 139;
    const x = (svg, index) => left + (svg.clientWidth - left - right) *
      (index - slider.min) / Math.max(1, slider.max - slider.min);

    function show(i) {
      selected = Math.min(+slider.max, Math.max(i, +slider.min));
      const current = date(dates[selected]);
      slider.value = selected;
      slider.setAttribute("aria-valuetext", longMonth.format(current));
      prev.disabled = selected === +slider.min;
      next.disabled = selected === +slider.max;
      root.querySelector(".itnow-month").textContent = longMonth.format(current);
      root.querySelector(".itnow-quarter").textContent =
        "Q" + (1 + Math.floor(current.getUTCMonth() / 3)) + " " + current.getUTCFullYear() + " · Total";
      root.querySelector(".itnow-total").textContent = signed(nowcast[selected]) + " log pts";
      panels.forEach(({svg, values, output, y, name}) => {
        output.value = signed(values[selected]);
        svg.setAttribute("aria-label", name + ", " + longMonth.format(current) + ", " + output.value + " log points");
        const px = x(svg, selected);
        const rule = svg.querySelector("line.cursor");
        rule.setAttribute("x1", px);
        rule.setAttribute("x2", px);
        const point = svg.querySelector("circle");
        point.style.display = values[selected] == null ? "none" : "";
        point.setAttribute("cx", px);
        point.setAttribute("cy", y(values[selected]));
      });
    }

    function draw() {
      const start = +slider.min, end = +slider.max;
      for (const panel of panels) {
        const {svg, values} = panel;
        const w = svg.clientWidth;
        const subset = values.slice(start, end + 1).filter(Number.isFinite);
        const low = Math.min(0, ...subset), high = Math.max(0, ...subset);
        const rough = (high - low || 1) / 4;
        const magnitude = 10 ** Math.floor(Math.log10(rough));
        const step = magnitude * [1, 2, 2.5, 5, 10].find(v => v >= rough / magnitude);
        const lo = Math.floor(low / step), hi = Math.max(lo + 1, Math.ceil(high / step));
        const y = v => top + (bottom - top) * (hi - v / step) / (hi - lo);
        panel.y = y;
        const label = (px, py, value, anchor) =>
          '<text x="' + px + '" y="' + py + '" text-anchor="' + anchor + '">' + value + '</text>';
        let markup = "";
        for (let k = lo; k <= hi; k++) {
          const py = y(k * step);
          markup += '<line x1="' + left + '" x2="' + (w - right) + '" y1="' + py +
            '" y2="' + py + '" stroke="var(--' + (k === 0 ? 'subtle' : 'grid') + ')"/>';
          markup += label(left - 7, py + 4, String(+(k * step).toFixed(5)).replace("-", "−"), "end");
        }
        // Label January at a regular interval, even when the window starts in December.
        const ticks = Math.min(6, Math.max(2, Math.floor((w - left - right) / 53)));
        const january = [];
        for (let i = start; i <= end; i++) {
          if (dates[i].slice(5, 7) === "01") january.push(i);
        }
        const stride = Math.max(1, Math.ceil((january.length - 1) / (ticks - 1)));
        for (let j = january.length - 1; j >= 0; j -= stride) {
          const i = january[j];
          markup += label(x(svg, i), 158, dates[i].slice(0, 4), "middle");
        }
        let path = "", move = true;
        for (let i = start; i <= end; i++) {
          if (values[i] == null) { move = true; continue; }
          path += (move ? "M" : "L") + x(svg, i).toFixed(2) + " " + y(values[i]).toFixed(2);
          move = false;
        }
        svg.innerHTML = markup +
          '<path d="' + path + '" fill="none" stroke="var(--series)" stroke-width="2" stroke-linejoin="round"/>' +
          '<line class="cursor" y1="' + top + '" y2="' + bottom + '" stroke="var(--subtle)" stroke-dasharray="3,3"/>' +
          '<circle r="4.3" fill="var(--series)" stroke="var(--surface)" stroke-width="1.5"/>';
      }
      show(selected);
    }

    slider.addEventListener("input", () => show(+slider.value));
    prev.addEventListener("click", () => show(selected - 1));
    next.addEventListener("click", () => show(selected + 1));
    for (const {svg} of panels) {
      const pick = event => {
        const rect = svg.getBoundingClientRect();
        const fraction = (event.clientX - rect.left - left) / (rect.width - left - right);
        show(Math.round(+slider.min + fraction * (slider.max - slider.min)));
      };
      svg.addEventListener("click", pick);
      svg.addEventListener("pointermove", e => {
        if (e.pointerType === "mouse" && e.buttons === 1) pick(e);
      });
    }
    ranges(root, dates, (start, end) => {
      slider.min = start;
      slider.max = end;
      draw();
    });
    new ResizeObserver(draw).observe(root.querySelector(".itnow-series"));
  }

  document.querySelectorAll(".itnow-figure").forEach(async root => {
    try {
      const response = await fetch(root.dataset.source, {cache: "no-cache"});
      if (!response.ok) throw new Error("Missing ITNOW data " + response.status);
      const data = await response.json();
      if (root.querySelector(".itnow-breakdown")) contributions(root, data);
      else historical(root, data);
    } catch (error) {
      root.textContent = "Unable to load the figure.";
      console.error(error);
    }
  });
})();
