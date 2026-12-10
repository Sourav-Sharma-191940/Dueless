"use client";

import { useState, type ReactNode } from "react";
import { Cloud, HardDrive, ShieldCheck } from "lucide-react";
import { Badge, Button, IconTile } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { LoadError } from "@/shared/ui/QueryStates";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/utils";
import { useDisconnectGoogle, useSetStorageProvider, useStartGoogleConnect, useStorageSettings } from "../hooks";

function Option({
  icon,
  title,
  active,
  children,
}: {
  icon: ReactNode;
  title: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cn("grid gap-2.5 rounded-lg border border-border p-3.5", active && "border-primary-accent bg-primary-soft/40")}
    >
      <div className="flex items-center gap-2.5">
        <IconTile size="sm">{icon}</IconTile>
        <strong className="flex-1 text-sm">{title}</strong>
        {active && <Badge tone="emerald">In use for new documents</Badge>}
      </div>
      {children}
    </section>
  );
}

/** Choose where new documents are kept, and connect or disconnect Google Drive. */
export function StorageSettingsModal({ onClose }: { onClose: () => void }) {
  const { data: settings, isPending, isError, refetch } = useStorageSettings();
  const setProvider = useSetStorageProvider();
  const connect = useStartGoogleConnect();
  const disconnect = useDisconnectGoogle();
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

  const startConnect = () =>
    connect.mutate(undefined, {
      // Google's consent screen is another site, so this leaves the app; it brings the user back.
      onSuccess: ({ authorizationUrl }) => window.location.assign(authorizationUrl),
    });

  return (
    <FormModal
      title="Where documents are kept"
      subtitle="Choose the storage for new documents. Files already uploaded stay where they are."
      size="sm"
      onClose={onClose}
    >
      {isPending ? (
        <div role="status" aria-label="Loading storage settings" className="grid gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-36" />
        </div>
      ) : isError ? (
        <LoadError what="storage settings" onRetry={() => void refetch()} />
      ) : (
        <div className="grid gap-3">
          <Option icon={<HardDrive size="1.0625rem" />} title="Dueless storage" active={settings.provider === "default"}>
            <p className="text-xs leading-4 text-muted-foreground">
              Files are kept in Dueless&apos;s private storage and are only reachable by signed-in members of this
              workspace.
            </p>
            {settings.provider !== "default" && (
              <Button
                variant="secondary"
                size="sm"
                className="justify-self-start"
                disabled={setProvider.isPending}
                onClick={() =>
                  setProvider.mutate("default", { onSuccess: () => toast.success("New documents will use Dueless storage") })
                }
              >
                Use Dueless storage
              </Button>
            )}
          </Option>

          <Option icon={<Cloud size="1.0625rem" />} title="Your Google Drive" active={settings.provider === "gdrive"}>
            <p className="text-xs leading-4 text-muted-foreground">
              Dueless makes a <strong>Dueless</strong> folder in your Drive, with a subfolder for each kind of document
              (and one for each loan), and keeps your files there. You can open, move or delete them in Drive
              yourself.
            </p>
            <p className="flex items-start gap-1.5 text-2xs leading-3.5 text-subtle-foreground">
              <ShieldCheck size="0.9375rem" className="mt-px shrink-0" />
              Dueless asks Google only for access to files and folders it creates itself. It cannot see anything
              else in your Drive. Files you add here pass through Dueless&apos;s server on their way to your Drive.
            </p>
            {!settings.google.configured ? (
              <p className="rounded-sm bg-muted px-2.5 py-2 text-xs text-muted-foreground">
                Google Drive is not set up on this server yet.
              </p>
            ) : !settings.google.connected ? (
              <Button className="justify-self-start" disabled={connect.isPending} onClick={startConnect}>
                {connect.isPending ? "Opening Google..." : "Connect Google Drive"}
              </Button>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">
                  Connected as <strong className="text-foreground">{settings.google.email || "your Google account"}</strong>
                </p>
                <div className="flex flex-wrap gap-2">
                  {settings.provider !== "gdrive" && (
                    <Button
                      size="sm"
                      disabled={setProvider.isPending}
                      onClick={() =>
                        setProvider.mutate("gdrive", { onSuccess: () => toast.success("New documents will go to Google Drive") })
                      }
                    >
                      Use Google Drive
                    </Button>
                  )}
                  {confirmingDisconnect ? (
                    <>
                      <Button
                        variant="danger-ghost"
                        size="sm"
                        disabled={disconnect.isPending}
                        onClick={() =>
                          disconnect.mutate(undefined, {
                            onSuccess: () => {
                              setConfirmingDisconnect(false);
                              toast.success("Google Drive disconnected");
                            },
                          })
                        }
                      >
                        Yes, disconnect
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => setConfirmingDisconnect(false)}>
                        Keep connected
                      </Button>
                      <p className="basis-full text-2xs text-subtle-foreground">
                        Your files stay in your Drive, but Dueless can no longer open them until you reconnect.
                      </p>
                    </>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => setConfirmingDisconnect(true)}>
                      Disconnect
                    </Button>
                  )}
                </div>
              </>
            )}
          </Option>
        </div>
      )}
    </FormModal>
  );
}
