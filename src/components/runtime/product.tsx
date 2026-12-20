import { TuningProduct } from "./tuning";
import { GatewayProduct } from "./gateway";
import { CommerceProduct } from "./commerce";
import { OpsProduct } from "./ops";
import { TalentProduct } from "./talent";
import { Ready, useRuntime } from "./context";
import { RagProduct } from "./rag";
export function Product() {
  return (
    <Ready>
      <Module />
    </Ready>
  );
}
function Module() {
  const { code, snapshot } = useRuntime();
  const reset = snapshot.history.find((e) =>
    ["$reset", "$clear"].includes(e.type),
  )?.id;
  const App = {
    "PRJ-05": TuningProduct,
    "PRJ-06": GatewayProduct,
    "PRJ-04": CommerceProduct,
    "PRJ-03": OpsProduct,
    "PRJ-02": TalentProduct,
    "PRJ-01": RagProduct,
  }[code];

  return <App key={reset} />;
}
