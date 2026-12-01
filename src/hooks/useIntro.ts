import { useEffect, useState } from "react";

/** True for the first moments after a component mounts, so entrance animations play once and not on later data changes. */
export const useIntro = (ms = 1800): boolean => {
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setIntro(false), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return intro;
};
