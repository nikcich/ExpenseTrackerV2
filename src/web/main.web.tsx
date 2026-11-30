import "vite/modulepreload-polyfill";
import React from "react";
import { createRoot } from "react-dom/client";
import { ChakraProvider } from "@chakra-ui/react";
import { ColorModeProvider } from "@/components/ui/color-mode";
import system from "@/theme";
import { setDefaultServiceFactory } from "@/services/ServiceProvider";
import { HttpService } from "@/services/HttpService";
import { WebRoot } from "./WebRoot";

setDefaultServiceFactory(() => new HttpService());

createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ChakraProvider value={system}>
      <ColorModeProvider forcedTheme="dark">
        <WebRoot />
      </ColorModeProvider>
    </ChakraProvider>
  </React.StrictMode>,
);
