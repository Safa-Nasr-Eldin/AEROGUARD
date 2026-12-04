# Export pooled grouped five-fold cross-validation scores for the interface.
# Training engines only: one held-out pre-failure checkpoint per engine.
# Predictions are scored as fd001_cross_validation.R makes them (no zero floor).
invisible(capture.output(source("fd001_cross_validation.R")))

errors <- cbind(age = predictions$age_error,
                age_sensor_3 = predictions$age_sensor_error,
                expanded = predictions$expanded_error)
metrics <- t(apply(errors, 2, function(error) {
  c(MAE = mean(abs(error)), RMSE = sqrt(mean(error^2)), bias = mean(error))
}))
# Sensor sets chosen inside each fold, written without commas for a flat CSV.
terms <- unique(gsub(", ", " + ", predictions$sensors))
cv <- data.frame(scope = "training_cv_pooled", model = rownames(metrics),
                 engines = nrow(errors), MAE = metrics[, "MAE"],
                 RMSE = metrics[, "RMSE"], bias = metrics[, "bias"],
                 expanded_terms = paste(terms, collapse = " | "), row.names = NULL)
stopifnot(nrow(errors) == 100L, anyDuplicated(predictions$engine_id) == 0L,
          all(is.finite(metrics)), !grepl(",", cv$expanded_terms[1]))

out <- "explorer_data"
if (!dir.exists(out)) dir.create(out)
write.csv(cv, file.path(out, "fd001_cv_scores.csv"), row.names = FALSE)
cat("Exported cross-validation scores for", nrow(errors), "training engines.\n")
