import "./studio.css";
import "./runtime.css";
import { RuntimeRoot } from "@/components/runtime/environment";
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ps">
      <RuntimeRoot>{children}</RuntimeRoot>
    </div>
  );
}
