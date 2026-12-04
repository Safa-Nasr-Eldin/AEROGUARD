# AEROGUARD Phase 1 | Read the text files in Dataset using base R.
audit_fd001 <- function(data_path = "Dataset") {
  files <- c("train_FD001.txt", "test_FD001.txt", "RUL_FD001.txt")
  paths <- file.path(data_path, files)
  missing_files <- paths[!file.exists(paths)]
  if (length(missing_files)) {
    stop("Missing data files: ", paste(missing_files, collapse = ", "))
  }
  print(list.files(data_path))

  fields <- c("engine_id", "cycle", paste0("setting_", 1:3),
              paste0("sensor_", 1:21))
  read_numeric <- function(file, labels) {
    path <- file.path(data_path, file)
    stopifnot(all(count.fields(path, quote = "", comment.char = "") == length(labels)))
    read.table(path, header = FALSE, col.names = labels,
               colClasses = "numeric", quote = "", comment.char = "")
  }
  train <- read_numeric(files[1], fields)
  test <- read_numeric(files[2], fields)
  truth <- read_numeric(files[3], "endpoint_rul")

  inspect <- function(data) {
    stopifnot(all(is.finite(data$engine_id)), all(is.finite(data$cycle)),
              anyDuplicated(data[c("engine_id", "cycle")]) == 0L)
    cycles <- split(data$cycle, data$engine_id)
    stopifnot(all(vapply(cycles, function(x) all(sort(x) == seq_along(x)), logical(1))))
    predictors <- data[setdiff(fields, c("engine_id", "cycle"))]
    distinct <- vapply(predictors, function(x) length(unique(x[!is.na(x)])), integer(1))
    list(rows = nrow(data), columns = ncol(data), engines = length(cycles),
         missing_cells = sum(is.na(data)),
         nonfinite_nonmissing = sum(!is.finite(as.matrix(data)) & !is.na(data)),
         constant = names(distinct)[distinct == 1L],
         observed_length_range = range(lengths(cycles)))
  }
  audit <- list(train = inspect(train), test = inspect(test),
                truth = c(rows = nrow(truth), columns = ncol(truth),
                          missing_cells = sum(is.na(truth))))
  print(audit)

  # Training trajectories reach failure. RUL therefore reaches zero.
  train_last <- ave(train$cycle, train$engine_id, FUN = max)
  train$rul <- train_last - train$cycle
  stopifnot(all(train$rul >= 0), all(train$rul[train$cycle == train_last] == 0))

  # The truth file has no IDs. FD001 labels are in engine ID order.
  # Check the expected IDs and label count before mapping row i to ID i.
  stopifnot(all(sort(unique(test$engine_id)) == seq_len(nrow(truth))),
            length(unique(test$engine_id)) == nrow(truth),
            all(is.finite(truth$endpoint_rul)), all(truth$endpoint_rul >= 0),
            all(truth$endpoint_rul == floor(truth$endpoint_rul)))
  test_last <- ave(test$cycle, test$engine_id, FUN = max)
  test$rul <- test_last - test$cycle + truth$endpoint_rul[test$engine_id]
  endpoints <- test[test$cycle == test_last, c("engine_id", "cycle", "rul")]
  endpoints <- endpoints[order(endpoints$engine_id), ]
  stopifnot(all(endpoints$rul == truth$endpoint_rul))
  cat("\nTraining RUL range\n")
  print(range(train$rul))
  cat("\nTest endpoint RUL range\n")
  print(range(endpoints$rul))
  cat("\nEngine 1, first and last observed cycles in each split\n")
  show_edges <- function(data) {
    engine <- data[data$engine_id == 1, c("engine_id", "cycle", "rul")]
    engine[c(which.min(engine$cycle), which.max(engine$cycle)), ]
  }
  print(list(train = show_edges(train), test = show_edges(test)))
  invisible(list(audit = audit, train = train, test = test, endpoints = endpoints))
}

# RStudio: source this script, then run result <- audit_fd001("Dataset").
# Terminal: Rscript --vanilla phase1_fd001.R Dataset
if (sys.nframe() == 0L && !interactive()) {
  args <- commandArgs(trailingOnly = TRUE)
  stopifnot(length(args) == 1L)
  audit_fd001(args[1])
}


