# Waterloo Scale PRB Event Simulator (v0.1)
A standalone single-event screening model. No project data is sent to the service; the browser computes everything locally. The hosted instance is private. This source does not change Prakriti's existing Vercel calculator.

## Run
Open the private Site or serve dist/ from a normal static web server; ES modules require HTTP(S) in most browsers. Run 'node test.mjs' from the source folder. The current UI default is explicitly synthetic. Clear it before entering field data.

## Inputs
Use minutes,inflow_lps,meter_l with interval-average inlet flow in L/s, or minutes,rain_mm,meter_l with interval rainfall depth in mm. meter_l is an interval difference of cumulative bore meter readings; leave a missing reading empty, never zero-fill a gap. Include zero-inflow tail intervals until recession is observed if the outlet meter covers that period. Keep all measurements on the same time grid. Specify actual ponding and media flow areas and the overflow depth. Describe each layer as name,thickness_m,K_m_s. Estimate bore conductance from the receiving bore's acceptance test, expressed as L/s per metre of head change; cap the linear relationship at the highest demonstrated safe test rate. If the test shows strongly nonlinear behaviour, replace the linear curve before field use.

## Method
V_initial + V_in = V_bore + V_overflow + V_end. The solver uses <= 60-second implicit substeps. The same flow goes through the saturated media and bore in series. The resistance is sum(L_i/(K_i A)) + 1000/C, in s/m², with C in L/s per m. The head is baseline inlet-to-receiving head plus ponding depth. Only positive head drives flow. Head is not the bore depth. No reverse flow, side losses, wetting-front storage, clogging or transient aquifer feedback is modelled. Rainfall mode uses a simple runoff coefficient without catchment routing. These assumptions limit what the model can support.

## QA and validation
The independent closed-form plateau check uses 2 L/s inflow, 1 L/s bore cap, 60 minutes and 1,000 L of pit storage; expected inflow 7,200 L, bore entry 3,600 L, overflow 2,600 L and final ponding 1,000 L. The other tests cover missing meter intervals, rainfall conversion, recession, negative driving head and invalid inputs. Synthetic QA is not field validation. Collect at least two storms with aligned inlet flow or rainfall, bore meter, ponding and overflow. Fit only against the calibration storm; use the other as hold-out. Report independent meter comparison, head series, sensitivity and water-balance residual. Bore entry is not the same as retained aquifer storage.

## Integration path
The library dist/model.mjs has no UI or dependencies. Import parseCSV, parseLayers and simulate into the original calculator as a separate event tab. Keep the original specific-yield arithmetic in a Quick Screening tab. Use boreL by interval to form a volumetric forcing time series for a separate calibrated MODFLOW model. Do not send the same bypass flow through an unsaturated recharge package. A prescribed-rate MODFLOW well cannot itself validate well acceptance. For a later HYDRUS-style module, model unsaturated matrix flow separately with measured retention and conductivity curves and reconcile the interface flux. Do not label this version HYDRUS or MODFLOW.
