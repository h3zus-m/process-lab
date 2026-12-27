// Browser-side coating trial evaluator. No libraries, system calls or allocation.
// One row represents one wafer, with five setting offsets and four reading errors.
namespace {
constexpr unsigned rows = 20000, inputs = 5, outputs = 4, terms = 7;
float deviations[rows][inputs + outputs];
double weights[outputs][terms];
double limits[outputs][2];
unsigned result[2 + outputs]; // passed, outside experimental settings, misses by check
}

extern "C" {
void* samples() { return deviations; }
void* equations() { return weights; }
void* windows() { return limits; }
void* counts() { return result; }

void evaluate(double power, double pressure, double mix, double gap, double temperature) {
    const double center[] = {power, pressure, mix, gap, temperature};
    for (auto& n : result) n = 0;
    for (const auto& wafer : deviations) {
        double x[inputs];
        bool beyond = false;
        for (unsigned i = 0; i < inputs; ++i) {
            x[i] = center[i] + wafer[i];
            beyond |= x[i] < -1 || x[i] > 1;
        }
        result[1] += beyond; // Preserve out-of-range draws in the published comparison.
        bool accepted = true;
        for (unsigned k = 0; k < outputs; ++k) {
            const auto& w = weights[k];
            double reading = w[0];
            for (unsigned i = 0; i < inputs; ++i) reading += w[i + 1] * x[i];
            reading += w[6] * x[0] * x[1]; // Power and pressure interact.
            reading += wafer[inputs + k];
            const bool meets = limits[k][0] <= reading && reading <= limits[k][1];
            result[k + 2] += !meets;
            accepted &= meets; // Count a failed wafer only once across the four tests.
        }
        result[0] += accepted;
    }
}
}
