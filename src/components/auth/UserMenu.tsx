"use client";

import { Menu, Portal } from "@chakra-ui/react";
import { useRouter } from "next/navigation";
import { isValidElement, type ReactElement, type ReactNode } from "react";

import { WcaPlayerLink, WcaSummaryLink } from "@/components/Link/WcaLinks";
import { navMenuContentProps, navMenuItemProps } from "@/components/layout/navStyles";
import { useAuth } from "@/contexts/AuthProvider";
import { useI18n } from "@/contexts/I18nProvider";
import { Auth, hasAuth, isLoggedIn } from "@/lib/auth";
import { logout } from "@/services/cubing-pro/auth/auth";

export function UserMenu({ children }: { children: ReactNode }) {
  const { currentUser, setCurrentUser } = useAuth();
  const { t } = useI18n();
  const router = useRouter();

  const loggedIn = isLoggedIn(currentUser?.id);
  const auth = currentUser?.Auth ?? 0;

  const handleSelect = async (key: string) => {
    if (key === "logout") {
      await logout();
      setCurrentUser(null);
      router.push("/login");
      return;
    }
    if (key === "login") {
      router.push("/login");
      return;
    }
    router.push(`/${key}`);
  };

  if (!loggedIn) {
    return <>{children}</>;
  }

  const items: { key: string; label: string | ReactElement; divider?: boolean }[] = [];

  if (currentUser?.CubeID) {
    items.push({ key: `player/${currentUser.CubeID}`, label: t("user.myHome") });
  }
  items.push({ key: "user/profile", label: t("user.profile") });
  const wcaId = currentUser?.WcaID?.trim().toUpperCase();
  if (wcaId) {
    items.push({ key: "wca", label: <WcaPlayerLink wcaId={wcaId}>{t("user.wcaProfile")}</WcaPlayerLink> });
  }
  items.push({ key: "wca-summary", label: <WcaSummaryLink wcaId={wcaId}>{t("shell.myWcaSummary")}</WcaSummaryLink> });
  items.push({ key: "user/kv-data", label: t("user.kvData") });
  items.push({ key: "_d1", label: "", divider: true });
  items.push({ key: "user/formula-discussions", label: t("forum.myDiscussions") });
  items.push({ key: "user/comments", label: t("forum.myComments") });
  items.push({ key: "_discussions", label: "", divider: true });

  if (hasAuth(auth, Auth.AuthOrganizers)) {
    items.push({ key: "admin/organizers", label: t("user.organizers") });
  }
  if (hasAuth(auth, Auth.AuthAdmin) || hasAuth(auth, Auth.AuthSuperAdmin)) {
    items.push({ key: "admin/admins", label: t("user.admins") });
  }
  if (items.some((i) => i.key.startsWith("admin/"))) {
    items.push({ key: "_d2", label: "", divider: true });
  }

  items.push({ key: "settings", label: t("user.settings") });
  items.push({ key: "logout", label: t("user.logout") });

  return (
    <Menu.Root id="app-header-user" positioning={{ placement: "bottom-end" }}>
      <Menu.Trigger asChild>{children}</Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content {...navMenuContentProps("48")}>
            {items.map((item) =>
              item.divider ? (
                <Menu.Separator key={item.key} />
              ) : isValidElement(item.label) ? (
                <Menu.Item key={item.key} value={item.key} asChild {...navMenuItemProps}>
                  {item.label}
                </Menu.Item>
              ) : (
                <Menu.Item
                  key={item.key}
                  value={item.key}
                  onClick={() => void handleSelect(item.key)}
                  {...navMenuItemProps}
                >
                  {item.label}
                </Menu.Item>
              ),
            )}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}
