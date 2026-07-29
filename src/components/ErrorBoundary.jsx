import React from "react";
import PropTypes from "prop-types";
import styled, { ThemeProvider } from "styled-components";
import { withTranslation } from "react-i18next";
import Button from "./ui/Button";
import theme from "../theme";

const ErrorWrapper = styled.div`
  margin: 40px auto;
  max-width: ${(props) => props.theme.maxWidth};
  text-align: center;
  padding: 20px;
`;

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error(error, info.componentStack);
  }

  render() {
    const { hasError } = this.state;
    const { children, t } = this.props;

    if (hasError) {
      // This boundary sits outside AuthProvider/ListsProvider so it can catch
      // errors from those providers too — which means it's also outside
      // Layout's ThemeProvider. It needs its own, or theme-based styling here
      // (including inside Button) would crash on `props.theme` being undefined.
      return (
        <ThemeProvider theme={theme}>
          <ErrorWrapper>
            <p>{t("errorBoundary.message")}</p>
            <Button
              visible
              btnType="plain"
              clicked={() => window.location.reload()}
            >
              {t("errorBoundary.reload")}
            </Button>
          </ErrorWrapper>
        </ThemeProvider>
      );
    }

    return children;
  }
}

ErrorBoundary.propTypes = {
  children: PropTypes.node.isRequired,
  t: PropTypes.func.isRequired,
};

export default withTranslation()(ErrorBoundary);
