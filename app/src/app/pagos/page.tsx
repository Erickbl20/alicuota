import { redirect } from "next/navigation";

// El feed publico de pagos se retiro: cada usuario ve solo su actividad. Para el pitch, /demo.
export default function Page() {
  redirect("/demo");
}
