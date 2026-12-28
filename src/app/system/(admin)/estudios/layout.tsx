"use client";

import {useAuth} from "@/contexts/AuthContext";
import {Estudies} from "@/components/ui/Icons";

import FullPanelSkeleton from "../../components/FullPanelSkeleton";
import Panel from "../../components/Panel";

export default function StudyCatalogLayout({children}: {children: React.ReactNode}) {
  const {user, isLoading} = useAuth();

  if (isLoading) return <FullPanelSkeleton />;
  if (!user) return <p className="p-6">Iniciá sesión para acceder al catálogo de estudios.</p>;

  const canManage = user.role === "admin" || user.role === "secretary";
  if (!canManage) {
    return (
      <Panel pageIcon={<Estudies />} pageTitle="Estudios">
        <p role="alert">No tenés permiso para acceder a esta sección.</p>
      </Panel>
    );
  }

  return children;
}
