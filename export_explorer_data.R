# Export the R predictions and official FD001 scores for the interface.
invisible(capture.output(source("fd001_final_evaluation.R")))

telemetry <- data$test[order(data$test$engine_id, data$test$cycle), ]
rows <- telemetry[c("engine_id", "cycle", "sensor_3", "sensor_11", "sensor_4")]
for (name in names(models)) {
  rows[[paste0(name, "_rul")]] <- pmax(predict(models[[name]], telemetry), 0)
}

endpoint_index <- match(rows$engine_id, endpoints$engine_id)
stopifnot(!anyNA(endpoint_index))
rows$is_endpoint <- rows$cycle == endpoints$cycle[endpoint_index]
rows$actual_endpoint_rul <- NA_real_
rows$actual_endpoint_rul[rows$is_endpoint] <- actual[endpoint_index[rows$is_endpoint]]

# Verify that the exported endpoint rows reproduce the official evaluation.
model_columns <- paste0(names(models), "_rul")
end_rows <- rows[rows$is_endpoint, ]
end_rows <- end_rows[match(endpoints$engine_id, end_rows$engine_id), ]
stopifnot(nrow(rows) == 13096L, nrow(end_rows) == 100L,
          anyDuplicated(end_rows$engine_id) == 0L,
          identical(end_rows$actual_endpoint_rul, actual),
          all(is.na(rows$actual_endpoint_rul[!rows$is_endpoint])),
          all(is.finite(as.matrix(rows[model_columns]))),
          isTRUE(all.equal(unname(as.matrix(end_rows[model_columns])), unname(bounded))))

summarize_scores <- function(errors, scope) {
  metrics <- t(apply(errors, 2, score))
  data.frame(scope = scope, model = rownames(metrics), engines = nrow(errors),
             MAE = metrics[, "MAE"], RMSE = metrics[, "RMSE"], bias = metrics[, "bias"],
             row.names = NULL)
}
scores <- rbind(
  summarize_scores(bounded - actual, "all_test_endpoints"),
  summarize_scores(bounded[near_failure, , drop = FALSE] - actual[near_failure],
                   "actual_rul_50_or_less")
)
out <- "explorer_data"
if (!dir.exists(out)) dir.create(out)
write.csv(rows, file.path(out, "fd001_test_cycles.csv"), row.names = FALSE, na = "")
write.csv(scores, file.path(out, "fd001_test_scores.csv"), row.names = FALSE)
cat("Exported", nrow(rows), "cycles and", nrow(scores), "metric rows.\n")
