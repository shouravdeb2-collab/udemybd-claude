import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";

export type Contacts = {
  facebook_url: string;
  facebook_label: string;
  whatsapp_number: string;
  whatsapp_label: string;
  show_on_login: boolean;
};

// A button appears only once the admin has filled in its link or number
// under Admin -> Settings.
export function ContactButtons({ onLogin = false }: { onLogin?: boolean }) {
  const { data } = useQuery<Contacts>({ queryKey: ["contacts"], queryFn: api.contacts });
  if (!data || (onLogin && !data.show_on_login)) return null;
  if (!data.facebook_url && !data.whatsapp_number) return null;

  const button = "flex-1 rounded-md py-2 px-4 text-center text-sm font-medium text-white hover:opacity-90";
  return (
    <div className="flex flex-wrap gap-3">
      {data.facebook_url && (
        <a href={data.facebook_url} target="_blank" rel="noopener noreferrer" className={`${button} bg-[#1877f2]`}>
          {data.facebook_label || "Facebook"}
        </a>
      )}
      {data.whatsapp_number && (
        <a
          href={`https://wa.me/${data.whatsapp_number}`}
          target="_blank"
          rel="noopener noreferrer"
          className={`${button} bg-[#128c4a]`}
        >
          {data.whatsapp_label || "WhatsApp"}
        </a>
      )}
    </div>
  );
}
