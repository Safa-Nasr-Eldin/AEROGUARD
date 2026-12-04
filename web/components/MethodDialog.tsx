import { useRef } from "react";

export function MethodDialog({ cvTerms }: { cvTerms: string | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sameEverywhere = cvTerms && !cvTerms.includes("|");

  return (
    <>
      <button type="button" className="btn btn-quiet" onClick={() => dialog.current?.showModal()} aria-haspopup="dialog">
        Method
      </button>
      <dialog
        ref={dialog}
        className="method"
        aria-labelledby="method-title"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <div className="method-body">
          <header className="method-head">
            <p className="eyebrow">Methodology</p>
            <h2 id="method-title">How the experiment works</h2>
            <form method="dialog">
              <button className="btn btn-quiet" aria-label="Close methodology">Close</button>
            </form>
          </header>

          <section>
            <h3>Research question</h3>
            <p>
              Do sensor readings improve estimates of an engine’s remaining useful life (RUL) beyond what its age in operating cycles already
              tells us? RUL is the number of further operating cycles before failure.
            </p>
          </section>

          <section>
            <h3>Data</h3>
            <p>
              NASA C-MAPSS subset FD001: recorded simulations of one engine type, one operating condition and one fault mode (HPC
              degradation). The <strong>100 training engines run until failure</strong>, so their RUL is known at every cycle. The{" "}
              <strong>100 test engines stop some time before failure</strong>. For each one, the official file gives a single number: the RUL
              after its last recorded cycle. These are simulations, not aircraft, and nothing here is live.
            </p>
          </section>

          <section>
            <h3>Three linear models</h3>
            <p>Each model is fitted by ordinary least squares on the training engines:</p>
            <ul>
              <li><strong>Age only</strong>: RUL ~ cycle. This is the baseline.</li>
              <li><strong>Age + Sensor 3</strong>: RUL ~ cycle + sensor 3</li>
              <li><strong>Expanded</strong>: RUL ~ cycle + sensor 3 + sensor 11 + sensor 4</li>
            </ul>
            <p>
              Before scoring, predictions below zero are set to zero, because remaining life cannot be negative. This lower bound was fixed in
              advance and applies to all three models. All predictions in this app are computed in R. The page only displays them.
            </p>
          </section>

          <section>
            <h3>Why whole engines were held out in cross-validation</h3>
            <p>
              Cycles from the same engine are strongly related. If some of an engine’s cycles were used for fitting and others for checking,
              the model would partly be checked on an engine it had already seen, and its error would look too good. Five-fold CV therefore
              assigns <strong>whole training engines</strong> to folds (20 per fold) and scores one random pre-failure checkpoint per held-out
              engine. Inside each fold, the expanded model’s two extra sensors were re-selected by forward selection.
              {sameEverywhere && ` Every fold arrived at the same set: ${cvTerms.replace(/sensor_/g, "Sensor ")}.`}
            </p>
          </section>

          <section>
            <h3>Why the official test scores one observation per engine</h3>
            <p>
              The official answer exists only at each test engine’s last recorded cycle. Scoring every cycle would reuse that one label many
              times and give engines with long records more weight. The test scores therefore use exactly one prediction per engine, at its
              endpoint. That is also why the explorer keeps the actual RUL hidden until the final observed cycle.
            </p>
          </section>

          <section>
            <h3>Reading the errors</h3>
            <p>
              Error = prediction − actual, in cycles. <strong>Positive means overestimated</strong>: the model said more life remained than
              really did. MAE averages the size of the misses, RMSE penalises large misses more, and signed bias averages the direction.
            </p>
          </section>

          <section>
            <h3>About the sensor labels</h3>
            <p>
              The dataset readme names the columns only “sensor measurement 1–21”. The bundled paper (Saxena et al., 2008, Table 2) lists 21
              outputs. <em>If</em> the columns follow that table’s order, Sensor 3 is T30 (total temperature at HPC outlet), Sensor 4 is T50
              (total temperature at LPT outlet), and Sensor 11 is Ps30 (static pressure at HPC outlet). The readme does not confirm that
              mapping, so the app keeps the sensor numbers, shows no units, and treats the tag positions on the drawing as illustrative.
            </p>
          </section>

          <section>
            <h3>What this does not show</h3>
            <p>
              The app shows no confidence intervals, failure probabilities, safety thresholds or maintenance advice, because none were
              estimated. The engine drawing is illustrative.
            </p>
          </section>
        </div>
      </dialog>
    </>
  );
}
