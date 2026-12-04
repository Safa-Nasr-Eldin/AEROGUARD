# FD001 | Diagnose the expanded model using training engines only.
invisible(capture.output(source("fd001_cross_validation.R")))

model <- fit_expanded(train)
cat("Training model:", deparse(formula(model)), "\n")
print(round(coef(model), 3))

# VIF measures how well the other predictors explain each predictor.
predictors <- model.frame(model)[-1]
vif <- vapply(names(predictors), function(term) {
  others <- setdiff(names(predictors), term)
  auxiliary <- lm(reformulate(others, response = term), data = predictors)
  1 / (1 - summary(auxiliary)$r.squared)
}, numeric(1))
cat("\nVariance inflation factors\n")
print(round(vif, 2))

held_out <- merge(predictions, checkpoints[c("engine_id", "rul")], by = "engine_id")
held_out$predicted_rul <- held_out$rul + held_out$expanded_error
held_out$rul_group <- cut(held_out$rul, breaks = c(0, 50, 100, Inf),
                          labels = c("1-50", "51-100", "101+"))
by_rul <- t(vapply(split(held_out$expanded_error, held_out$rul_group),
                   function(error) c(n = length(error), bias = mean(error),
                                     MAE = mean(abs(error))), numeric(3)))
cat("\nHeld-out errors by actual RUL (prediction minus actual)\n")
print(round(by_rul, 2))
cat("Negative held-out predictions:", sum(held_out$predicted_rul < 0), "\n")

# Measure adjacent-cycle residual correlation separately for each engine.
training_residuals <- data.frame(engine_id = train$engine_id, cycle = train$cycle,
                                 error = unname(residuals(model)))
lag_one <- vapply(split(training_residuals, training_residuals$engine_id),
                  function(engine) {
  error <- engine$error[order(engine$cycle)]
  cor(head(error, -1), tail(error, -1))
}, numeric(1))
cat("Median within-engine lag-1 residual correlation:",
    round(median(lag_one), 3), "\n")

plot(held_out$predicted_rul, held_out$expanded_error, pch = 19,
     xlab = "Predicted RUL (cycles)", ylab = "Prediction error (cycles)",
     main = "Held-out engines")
abline(h = 0, lty = 2)
