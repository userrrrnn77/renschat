import {
  createContext,
  useCallback,
  useContext,
  useRef,
  type ReactNode,
} from "react";

export type UploadHandler = (
  files: File[],
  projectId: string,
) => void | Promise<void>;

interface ProjectFilesUploadContextValue {
  register: (handler: UploadHandler) => () => void;
  upload: UploadHandler;
}

const ProjectFilesUploadContext =
  createContext<ProjectFilesUploadContextValue | null>(null);

export function ProjectFilesUploadProvider({
  children,
}: {
  children: ReactNode;
}) {
  const handlerRef = useRef<UploadHandler | null>(null);

  const register = useCallback((handler: UploadHandler) => {
    handlerRef.current = handler;
    return () => {
      if (handlerRef.current === handler) handlerRef.current = null;
    };
  }, []);

  const upload = useCallback<UploadHandler>(async (files, projectId) => {
    const handler = handlerRef.current;
    if (!handler) return;
    await handler(files, projectId);
  }, []);

  return (
    <ProjectFilesUploadContext.Provider value={{ register, upload }}>
      {children}
    </ProjectFilesUploadContext.Provider>
  );
}

export function useProjectFilesUpload(): ProjectFilesUploadContextValue {
  const ctx = useContext(ProjectFilesUploadContext);
  if (!ctx) {
    throw new Error(
      "useProjectFilesUpload must be used inside ProjectFilesUploadProvider",
    );
  }
  return ctx;
}
