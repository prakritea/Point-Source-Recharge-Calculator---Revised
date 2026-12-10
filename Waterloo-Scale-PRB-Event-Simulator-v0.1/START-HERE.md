# PRB Event Simulator | Handoff to Prakriti
Waterloo Scale · v0.1 · 9 December 2026

This ZIP contains the editable standalone simulator used in the first private release. The original Point Source Recharge Calculator on Vercel was not changed. The ZIP includes no credentials or real project measurements.

## Run it
1. Extract the ZIP and open a terminal in the extracted project folder.
2. Run `python -m http.server 8000 --bind 127.0.0.1 --directory dist` (use `python3` or `py -3` if needed).
3. Open `http://127.0.0.1:8000/`. Use a local server rather than double-clicking index.html, since the browser loads JavaScript modules.
4. Run `node test.mjs` in the project folder for the model checks. There are no npm packages to install.

## Add the logo and refine the design
- Edit `dist/index.html` for the header, wording, and layout. Add the approved Waterloo Scale SVG or PNG at `dist/assets/waterloo-scale-logo.svg` (adjust the extension if needed). Inside the HTML header add:
  
  `<img src="./assets/waterloo-scale-logo.svg" alt="Waterloo Scale" width="180">`
  
  Keep the logo responsive with `max-width:100%;height:auto`. If adjacent text already gives the same name, a decorative logo can use `alt=""`.
- The stylesheet is at the top of index.html. Start with the `:root` colour tokens; check the chart legend and button contrast on mobile and desktop.
- `dist/ui.mjs` contains form handling, the demo, chart and CSV export. The chart colours are in `draw()`.
- `dist/model.mjs` contains validation and the actual water-balance model. Leave it unchanged for branding-only edits. Keep the synthetic-demo warning and the units visible.
- After editing, run the tests and check the page at phone width. Load the synthetic demo, clear it, import a CSV, run the calculation and download results.

## Use and check the model
- The `templates/` folder contains blank input headers for measured-inflow and rainfall modes. Use only one input mode per event. The app also has a built-in synthetic demo.
- Inflow is an interval-average rate in L/s; rainfall is the interval depth in mm. The optional meter value is the bore's interval volume in litres. Subtract consecutive totaliser readings before importing; leave a missing reading blank rather than entering zero.
- Regression example: use `templates/benchmark_synthetic.csv`. Set pit area 2 m², overflow depth 0.5 m, initial ponding 0 m, filter area 2 m², baseline head 1 m, bore conductance 10 L/s/m, and bore cap 1 L/s. Set filter layers to `Media,0.2,0.001`. Expect 7,200 L inflow, 3,600 L modelled bore entry, 2,600 L overflow, 1,000 L final ponding and 0 L balance residual. The synthetic meter reads 3,500 L, so the difference is +100 L.
- The current model is a saturated media and bore screening model. Use site-measured inputs and validate on a separate storm before relying on outputs in a DPR. See README.md for the equations, assumptions and integration notes. It is not a HYDRUS or MODFLOW model.

## Reuse in the existing calculator
Use `dist/model.mjs` as a dependency-free calculation module in a dedicated PRB Event tab. Keep the current water-table-fluctuation tool as a separate screening view. If the standalone page is hosted, serve the contents of `dist/` as static files; there is no build step or API. Test on a preview or development branch before changing the original deployed calculator.
