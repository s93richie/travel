"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { Palette } from "lucide-react";

type Appearance = "original"|"notebook";
const key = "tabi.appearance";
const AppearanceContext = createContext<{appearance:Appearance;change:(value:Appearance)=>void}>({appearance:"notebook",change:()=>{}});

export function AppearanceProvider({children}:{children:React.ReactNode}) {
  const [appearance,setAppearance] = useState<Appearance>("notebook");

  function apply(value:Appearance) {
    setAppearance(value);
    document.documentElement.dataset.appearance=value;
  }

  useEffect(()=>{
    try { apply(localStorage.getItem(key)==="original"?"original":"notebook"); } catch {}
    const sync=(event:StorageEvent)=>{
      if(event.key===key||event.key===null)apply(event.newValue==="original"?"original":"notebook");
    };
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);

  function change(value:Appearance) {
    apply(value);
    try { localStorage.setItem(key,value); } catch {}
  }

  return <AppearanceContext.Provider value={{appearance,change}}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  return useContext(AppearanceContext).appearance;
}

export default function AppearancePicker() {
  const {appearance,change} = useContext(AppearanceContext);
  return <label className="appearance-picker"><Palette size={15}/><span>風格</span>
    <select aria-label="顯示風格" value={appearance} onChange={event=>change(event.target.value==="notebook"?"notebook":"original")}>
      <option value="original">原版</option><option value="notebook">旅遊手帳</option>
    </select>
  </label>;
}
