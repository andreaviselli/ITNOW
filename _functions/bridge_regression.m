function [prediction,beta,centered,mu] = bridge_regression(X,y,current)
%BRIDGE_REGRESSION One expanding OLS fit, with and without mean centering.
prediction=NaN; beta=NaN(size(X,2)+1,1); centered=beta; mu=NaN(1,size(X,2));
if size(X,1)<12; return; end
mu=mean(X,1); sigma=std(X,1,1);
if any(~isfinite(sigma) | sigma<=0); error('bridge_regression:Variation','Covariates must vary.'); end
design=[ones(size(X,1),1),(X-mu)./sigma];
if rank(design)<size(design,2); error('bridge_regression:Rank','The training design is not full rank.'); end
standard=design\y;
slopes=standard(2:end)./sigma';
% The intercept on the centered design is the training mean of log growth.
centered=[standard(1);slopes];
beta=[standard(1)-mu*slopes;slopes];
if all(isfinite(current)); prediction=[1,current]*beta; end
end
