# AEROGUARD Studio | Export model evidence that the canonical R exports omit.
# Read-only use of the project pipeline: it sources the original scripts from
# the project root and writes only to studio/public/data/derived/.
#
#   cd <project root>
#   D:\Tools\R\bin\Rscript.exe --vanilla studio/scripts/data/export_model_evidence.R
#
# Outputs (all CSV, no new statistics beyond what the pipeline scripts compute):
#   model_coefficients.csv   OLS estimates of the three frozen models (fd001_final_evaluation.R)
#   model_fit.csv            n, R^2, adjusted R^2 of the same fits (summary.lm)
#   expanded_inference.csv   cluster-robust CR1 table exactly as fd001_inference.R computes it
#   expanded_wald.csv        joint sensor Wald test from fd001_inference.R
#   expanded_vif.csv         VIFs, same code as fd001_diagnostics.R
#   training_means.csv       training means of RUL and each predictor
#   cv_checkpoints.csv       per-engine held-out checkpoint errors from fd001_cross_validation.R
stopifnot(file.exists("phase1_fd001.R"), file.exists("fd001_inference.R"))
out <- file.path("studio", "public", "data", "derived")
dir.create(out, recursive = TRUE, showWarnings = FALSE)

final <- new.env()
invisible(capture.output(sys.source("fd001_final_evaluation.R", envir = final)))
inference <- new.env()
invisible(capture.output(sys.source("fd001_inference.R", envir = inference)))
cv <- new.env()
invisible(capture.output(sys.source("fd001_cross_validation.R", envir = cv)))

coefs <- do.call(rbind, lapply(names(final$models), function(name) {
  b <- coef(final$models[[name]])
  data.frame(model = name, term = names(b), estimate = unname(b))
}))
write.csv(coefs, file.path(out, "model_coefficients.csv"), row.names = FALSE)

fit <- do.call(rbind, lapply(names(final$models), function(name) {
  s <- summary(final$models[[name]])
  data.frame(model = name, n = nobs(final$models[[name]]),
             engines = length(unique(final$train$engine_id)),
             r_squared = s$r.squared, adj_r_squared = s$adj.r.squared)
}))
write.csv(fit, file.path(out, "model_fit.csv"), row.names = FALSE)

# The inference model must be the same fit as the frozen expanded model.
stopifnot(isTRUE(all.equal(coef(inference$model), coef(final$models$expanded))))
tab <- inference$coefficients
write.csv(data.frame(term = rownames(tab), estimate = tab[, "estimate"], se_cr1 = tab[, "se"],
                     lower_95 = tab[, "lower_95"], upper_95 = tab[, "upper_95"], p = tab[, "p"],
                     df = inference$df),
          file.path(out, "expanded_inference.csv"), row.names = FALSE)
write.csv(data.frame(F = inference$wald_f, df1 = inference$q, df2 = inference$df,
                     p = pf(inference$wald_f, inference$q, inference$df, lower.tail = FALSE)),
          file.path(out, "expanded_wald.csv"), row.names = FALSE)

predictors <- model.frame(final$models$expanded)[-1]
vif <- vapply(names(predictors), function(term) {
  others <- setdiff(names(predictors), term)
  auxiliary <- lm(reformulate(others, response = term), data = predictors)
  1 / (1 - summary(auxiliary)$r.squared)
}, numeric(1))
write.csv(data.frame(term = names(vif), vif = unname(vif)), file.path(out, "expanded_vif.csv"), row.names = FALSE)

vars <- c("rul", "cycle", "sensor_3", "sensor_11", "sensor_4")
write.csv(data.frame(variable = vars, mean = vapply(final$train[vars], mean, numeric(1)),
                     sd = vapply(final$train[vars], sd, numeric(1)),
                     min = vapply(final$train[vars], min, numeric(1)),
                     max = vapply(final$train[vars], max, numeric(1))),
          file.path(out, "training_means.csv"), row.names = FALSE)

held <- merge(cv$predictions, cv$checkpoints[c("engine_id", "cycle", "rul")], by = "engine_id")
held <- held[order(held$engine_id), c("engine_id", "fold", "cycle", "rul", "age_error", "age_sensor_error",
                                      "expanded_error")]
stopifnot(nrow(held) == 100L)
write.csv(held, file.path(out, "cv_checkpoints.csv"), row.names = FALSE)
cat("Exported model evidence to", out, "\n")
