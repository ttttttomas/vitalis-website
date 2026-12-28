"use client";
import Link from "next/link";
import {useEffect, useState, useRef} from "react";

import {UserPatient, UserCompany, StudiesCategory} from "@/types";

import {ArrowLeft, Estudies} from "@/components/ui/Icons";
import {dataService} from "@/services/dataService";
import {buildStudyCatalog, CONSENT_STUDY_TYPE, filterStudyCompanies, HEIGHT_STUDY_TYPE, isSpecialStudyPdf, normalizeSearch} from "@/lib/studyOrder";

import Panel from "../../components/Panel";

export default function page() {
  const [view, setView] = useState<"selection" | "companies" | "patients">("selection");
  const [patients, setPatients] = useState<UserPatient[]>([]);
  const [companies, setCompanies] = useState<UserCompany[]>([]);
  const [studyCategories, setStudyCategories] = useState<StudiesCategory[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const catalogRequest = useRef(0);
  const [loading, setLoading] = useState(true);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [patientQuery, setPatientQuery] = useState("");
  const [companyQuery, setCompanyQuery] = useState("");

  // Modal State
  const [selectedPatientForStudy, setSelectedPatientForStudy] = useState<UserPatient | null>(null);
  const [fileName, setFileName] = useState<string>("Sin archivos seleccionados");
  const [studyType, setStudyType] = useState<string>("");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [date, setDate] = useState<string>("");

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [patientsRes, companiesRes] = await Promise.all([
          dataService.getPatients(),
          dataService.getCompanie(),
        ]);

        setPatients(patientsRes);
        setCompanies(companiesRes);
      } catch (error) {
        console.error("Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    };

    void fetchData();
  }, []);

  const handleParticularClick = () => {
    setPatientQuery("");
    setSelectedCompanyId(null);
    setView("patients");
  };

  const handleEmpresaClick = () => {
    setCompanyQuery("");
    setView("companies");
  };

  const handleCompanyClick = (companyId: string) => {
    setPatientQuery("");
    setSelectedCompanyId(companyId);
    setView("patients");
  };

  const loadStudyCategories = async () => {
    const request = ++catalogRequest.current;
    setCatalogLoading(true);
    setCatalogError("");
    setStudyCategories([]);
    setStudyType("");
    try {
      const categories = await dataService.getCategories();
      if (request === catalogRequest.current) setStudyCategories(categories);
    } catch {
      if (request === catalogRequest.current) {
        setCatalogError("No se pudo cargar el catálogo de estudios. Intentá nuevamente.");
      }
    } finally {
      if (request === catalogRequest.current) setCatalogLoading(false);
    }
  };

  const handlePatientClick = (patient: UserPatient) => {
    setSelectedPatientForStudy(patient);
    void loadStudyCategories();
  };

  const closeModal = () => {
    ++catalogRequest.current;
    setSelectedPatientForStudy(null);
    setStudyCategories([]);
    setCatalogLoading(false);
    setCatalogError("");
    setFileName("Sin archivos seleccionados");
    setStudyType("");
    setDate("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleBack = () => {
    if (view === "patients" && selectedCompanyId) {
      setView("companies");
      setSelectedCompanyId(null);
    } else {
      setView("selection");
      setSelectedCompanyId(null);
    }
  };

  const {configured, documents} = buildStudyCatalog(studyCategories);
  const selectedOption = [...configured, ...documents].find(option => option.value === studyType);
  const canSubmit = !catalogLoading && !catalogError && !!selectedOption && !selectedOption.conflictingReport;
  const requiresPdf = isSpecialStudyPdf(studyType);
  const consentStudyType = CONSENT_STUDY_TYPE;
  const heightStudyType = HEIGHT_STUDY_TYPE;

  const handleChangeStudyType = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextStudyType = e.target.value;

    setStudyType(nextStudyType);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!selectedPatientForStudy) {
      console.error("No patient selected");

      return;
    }

    if (!canSubmit) {
      alert("Seleccioná un estudio válido del catálogo actualizado.");
      return;
    }

    const f = new FormData();
    const file = fileRef.current?.files?.[0];

    if (!file) {
      alert(
        studyType === consentStudyType
          ? "Selecciona el PDF del consentimiento informado"
          : "Selecciona el archivo del estudio",
      );
      return;
    }

    if (requiresPdf && !file.name.toLowerCase().endsWith(".pdf")) {
      alert("Este estudio debe adjuntarse en formato PDF");
      return;
    }

    f.append("study_files", file);
    f.append("study_type", studyType);
    f.append("status", requiresPdf ? "Disponible" : "pending");

    try {
      const res = await dataService.postStudie(selectedPatientForStudy.id, f);

      console.log(res);
      alert("Estudio cargado correctamente");
      closeModal();
    } catch (error) {
      console.error("Error uploading study:", error);
      const response = (error as {response?: {data?: {detail?: unknown}}})?.response;
      alert(
        typeof response?.data?.detail === "string"
          ? response.data.detail
          : "Error al cargar el estudio",
      );
    }
  };

  const getFilteredPatients = () => {
    if (view !== "patients") return [];
    const terms = normalizeSearch(patientQuery).split(" ").filter(Boolean);
    return patients.filter((p) => {
      if (selectedCompanyId ? p.company_id !== selectedCompanyId : p.company_id) return false;
      const name = normalizeSearch(`${p.first_name ?? ""} ${p.last_name ?? ""}`);
      return terms.every((term) => name.includes(term));
    });
  };

  const filteredPatients = getFilteredPatients();
  const filteredCompanies = view === "companies" ? filterStudyCompanies(companies, companyQuery) : [];

  if (loading) {
    return (
      <Panel pageIcon={<Estudies />} pageTitle="Carga de estudios">
        <div className="flex h-full w-full items-center justify-center">
          <div className="h-16 w-16 animate-spin rounded-full border-4 border-t-4 border-gray-200 border-t-blue-600" />
        </div>
      </Panel>
    );
  }

  return (
    <Panel pageIcon={<Estudies />} pageTitle="Carga de estudios">
      <div className="mb-4">
        {view !== "selection" && (
          <button className="flex cursor-pointer items-center gap-1 font-bold" onClick={handleBack}>
            <ArrowLeft />
            Volver
          </button>
        )}
      </div>

      {view === "selection" && (
        <>
          <h1 className="my-5 text-center text-xl font-bold">¿Que tipo de paciente es?</h1>
          <section className="flex items-center justify-around gap-2">
            <div
              className="border-blue flex size-[200px] cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 text-black hover:bg-blue-200"
              role="button"
              tabIndex={0}
              onClick={handleParticularClick}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleParticularClick();
              }}
            >
              <p className="text-center text-lg font-semibold">Particular</p>
            </div>
            <div
              className="border-blue flex size-[200px] cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 text-black hover:bg-blue-200"
              role="button"
              tabIndex={0}
              onClick={handleEmpresaClick}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleEmpresaClick();
              }}
            >
              <p className="text-center text-lg font-semibold">Empresa</p>
            </div>
          </section>
        </>
      )}

      {view === "companies" && (
        <>
          <h1 className="my-3 text-center text-xl font-bold">Empresas</h1>
          <label className="mb-4 block">
            <span className="mb-1 block font-semibold">Buscar por empresa o responsable</span>
            <input
              type="search"
              className="w-full max-w-md rounded-lg border border-gray-400 px-3 py-2"
              value={companyQuery}
              onChange={(event) => setCompanyQuery(event.target.value)}
              placeholder="Ingresá un nombre o responsable"
            />
          </label>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {filteredCompanies.map((company) => (
              <div
                key={company.id}
                className="border-blue cursor-pointer rounded-lg border p-6 shadow-md hover:bg-blue-100"
                role="button"
                tabIndex={0}
                onClick={() => handleCompanyClick(company.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCompanyClick(company.id);
                }}
              >
                <h3 className="text-lg font-bold">{company.name}</h3>
                <p className="text-sm text-gray-600">Responsable: {company.responsable_name}</p>
              </div>
            ))}

            {filteredCompanies.length === 0 && (
              <p className="col-span-full text-center" role="status">
                {companyQuery.trim() ? "No hay empresas que coincidan con la búsqueda." : "No se encontraron empresas."}
              </p>
            )}
          </div>
        </>
      )}

      {view === "patients" && (
        <>
          <h2 className="mb-4 text-center text-xl font-bold">
            {selectedCompanyId ? "Empleados de la empresa" : "Pacientes Particulares"}
          </h2>
          <label className="mb-4 block">
            <span className="mb-1 block font-semibold">Buscar por nombre o apellido</span>
            <input
              type="search"
              className="w-full max-w-md rounded-lg border border-gray-400 px-3 py-2"
              value={patientQuery}
              onChange={(event) => setPatientQuery(event.target.value)}
              placeholder="Ingresá un nombre o apellido"
            />
          </label>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {filteredPatients.map((patient) => (
              <div
                key={patient.id}
                className="border-blue cursor-pointer rounded-lg border p-6 shadow-md hover:bg-blue-100"
                role="button"
                tabIndex={0}
                onClick={() => handlePatientClick(patient)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handlePatientClick(patient);
                }}
              >
                <h3 className="text-lg font-bold">
                  {patient.first_name} {patient.last_name}
                </h3>
                <p className="text-sm text-gray-600">DNI: {patient.dni}</p>
                <p className="text-sm text-gray-600">OS: {patient.social_security || "-"}</p>
              </div>
            ))}
            {filteredPatients.length === 0 && (
              <p className="col-span-3 text-center">
                {patientQuery.trim() ? "No hay pacientes que coincidan con la búsqueda." : "No hay pacientes para mostrar."}
              </p>
            )}
          </div>
        </>
      )}

      {selectedPatientForStudy && (
        <section className="bg-primary fixed top-1/2 left-1/2 z-50 max-h-[95vh] w-[80%] max-w-5xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl shadow-2xl">
          <div className="flex w-full flex-col items-center justify-center gap-6 bg-[#f4f6f8] px-6 py-10">
            <img alt="Logo" className="w-28" src="/logo.png" />
            <h2 className="text-xl font-bold text-gray-800">
              Cargar estudio para {selectedPatientForStudy.first_name}{" "}
              {selectedPatientForStudy.last_name}
            </h2>
            <form className="w-full max-w-3xl space-y-4" onSubmit={handleSubmit}>
              {/* Fecha */}
              <div className="relative">
                <input
                  required
                  className="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-gray-900 outline-none focus:border-gray-400 focus:ring-2 focus:ring-gray-200"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>

              {/* Select */}
              <div className="relative">
                <select
                  required
                  aria-label="Estudio realizado"
                  disabled={catalogLoading || !!catalogError}
                  className="w-full appearance-none rounded-xl border border-gray-300 bg-white px-4 py-3 pr-10 text-gray-900 outline-none focus:border-gray-400 focus:ring-2 focus:ring-gray-200"
                  value={studyType}
                  onChange={handleChangeStudyType}
                >
                  <option disabled className="text-gray-400" value="">
                    {catalogLoading ? "Cargando estudios…" : "Estudio realizado"}
                  </option>
                  {!catalogLoading && !catalogError && (
                    <>
                      {configured.length > 0 && (
                        <optgroup label="Estudios configurados por administración">
                          {configured.map((option) => (
                            <option key={option.value} value={option.value} disabled={option.conflictingReport}>
                              {option.label}{option.conflictingReport ? " (revisar informe en administración)" : ""}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {documents.length > 0 && (
                        <optgroup label="Documentos especiales (PDF)">
                          {documents.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  )}
                </select>

                <div className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-gray-500">
                  ▾
                </div>
              </div>

              {catalogError && (
                <div className="flex flex-wrap items-center gap-2 text-sm text-red-700" role="alert">
                  <span>{catalogError}</span>
                  <button type="button" className="underline" onClick={() => void loadStudyCategories()}>Reintentar</button>
                </div>
              )}
              {!catalogLoading && !catalogError && configured.length === 0 && (
                <p className="text-sm text-gray-600">No hay estudios configurados por administración.</p>
              )}
              {!catalogLoading && !catalogError && configured.some(option => option.conflictingReport) && (
                <p className="text-sm text-amber-800" role="status">
                  Hay estudios con el mismo nombre y distintos requisitos de informe. Administración debe corregirlos para habilitar su carga.
                </p>
              )}
              <div className="space-y-1">
                <label className="block text-sm font-medium text-gray-800" htmlFor="study-pdf">
                  {studyType === consentStudyType
                    ? "Subir consentimiento informado (PDF)"
                    : studyType === heightStudyType
                      ? "Subir cuestionario de altura completado (PDF)"
                      : "Subir archivo del estudio"}
                </label>
                <input
                  ref={fileRef}
                  accept={requiresPdf ? ".pdf,application/pdf" : "application/pdf,image/*"}
                  className="w-full rounded-lg border border-gray-300 bg-white p-2 text-gray-900"
                  id="study-pdf"
                  name="study-pdf"
                  required
                  type="file"
                  onChange={(e) => {
                    const selectedFile = e.target.files?.[0];
                    if (
                      requiresPdf &&
                      selectedFile &&
                      !selectedFile.name.toLowerCase().endsWith(".pdf")
                    ) {
                      e.target.value = "";
                      setFileName("Sin archivos seleccionados");
                      alert("Este documento debe ser un archivo PDF");
                      return;
                    }
                    setFileName(selectedFile ? selectedFile.name : "Sin archivos seleccionados");
                  }}
                />
                <p className="text-sm text-gray-500">{fileName}</p>
              </div>

              {/* Botones */}
              <div className="space-y-3 pt-2">
                <button
                  className="w-full cursor-pointer rounded-xl bg-sky-500 py-3 font-semibold text-white shadow-sm transition hover:bg-sky-600 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                  type="submit"
                  disabled={!canSubmit}
                >
                  Subir
                </button>

                <button
                  className="w-full cursor-pointer rounded-xl border border-gray-300 bg-white py-3 font-semibold text-gray-900 transition hover:bg-gray-50"
                  type="button"
                  onClick={closeModal}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </section>
      )}
    </Panel>
  );
}
