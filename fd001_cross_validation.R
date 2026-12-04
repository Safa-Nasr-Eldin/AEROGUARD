# FD001 | Compare three models on engines held out from model fitting.
source("phase1_fd001.R")
invisible(capture.output(audit <- audit_fd001()))
train <- audit$train

# Assign whole engines to five equally sized folds.
set.seed(42)
engine_ids <- sample(sort(unique(train$engine_id)))
folds <- split(engine_ids, rep(seq_len(5), length.out = length(engine_ids)))

# Fix one pre-failure checkpoint per engine for all models.
set.seed(43)
checkpoints <- do.call(rbind, lapply(split(train, train$engine_id), function(engine) {
  observed <- engine[engine$rul > 0, ]
  observed[sample.int(nrow(observed), 1), ]
}))

# Add two sensors to the age + Sensor 3 model by reducing training RSS.
fit_expanded <- function(fit_data) {
  candidates <- paste0("sensor_", 1:21)
  candidates <- candidates[vapply(fit_data[candidates],
                                  function(x) length(unique(x)) > 1, logical(1))]
  predictors <- c("cycle", "sensor_3")
  for (step in seq_len(2)) {
    remaining <- setdiff(candidates, predictors)
    fits <- lapply(remaining, function(sensor) {
      lm(reformulate(c(predictors, sensor), response = "rul"),
         data = fit_data, singular.ok = FALSE)
    })
    best <- which.min(vapply(fits, deviance, numeric(1)))
    predictors <- c(predictors, remaining[best])
  }
  fits[[best]]
}

predictions <- do.call(rbind, lapply(seq_along(folds), function(fold) {
  validation_ids <- folds[[fold]]
  fit_data <- train[!train$engine_id %in% validation_ids, ]
  held_out <- checkpoints[checkpoints$engine_id %in% validation_ids, ]
  stopifnot(!any(held_out$engine_id %in% fit_data$engine_id))

  age <- lm(rul ~ cycle, data = fit_data)
  age_sensor <- lm(rul ~ cycle + sensor_3, data = fit_data)
  expanded <- fit_expanded(fit_data)
  data.frame(fold = fold, engine_id = held_out$engine_id,
             age_error = predict(age, held_out) - held_out$rul,
             age_sensor_error = predict(age_sensor, held_out) - held_out$rul,
             expanded_error = predict(expanded, held_out) - held_out$rul,
             sensors = paste(attr(terms(expanded), "term.labels")[-1], collapse = ", "))
}))

stopifnot(all(lengths(folds) == 20), anyDuplicated(predictions$engine_id) == 0L,
          setequal(predictions$engine_id, train$engine_id))

score <- function(data) {
  c(age_mae = mean(abs(data$age_error)),
    age_sensor_mae = mean(abs(data$age_sensor_error)),
    age_rmse = sqrt(mean(data$age_error^2)),
    age_sensor_rmse = sqrt(mean(data$age_sensor_error^2)),
    expanded_mae = mean(abs(data$expanded_error)),
    expanded_rmse = sqrt(mean(data$expanded_error^2)))
}

fold_scores <- t(vapply(split(predictions, predictions$fold), score, numeric(6)))
print(round(rbind(fold_scores, pooled = score(predictions)), 2))
cat("Engines with lower absolute error after adding Sensor 3:",
    sum(abs(predictions$age_sensor_error) < abs(predictions$age_error)),
    "of", nrow(predictions), "\n")

print(unique(predictions[c("fold", "sensors")]), row.names = FALSE)
cat("Refit on all training engines:", deparse(formula(fit_expanded(train))), "\n")
