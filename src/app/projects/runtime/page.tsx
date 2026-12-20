import { Environments } from "@/components/runtime/environment";
export default function RuntimeManagement() {
  return (
    <div className="mx-auto max-w-3xl p-4 lg:py-10">
      <div className="box pad">
        <Environments />
      </div>
    </div>
  );
}
